'use server';

import { eq } from 'drizzle-orm';
import { auditStmt } from '@/lib/audit';
import { verifyDummy, verifyPassword } from '@/lib/auth/password';
import { clearRateLimit, clientIp, decrementRateLimit, rateLimit } from '@/lib/auth/rate-limit';
import { destroyOtherSessions } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { staff } from '@/lib/db/schema';
import { runBatch } from '@/lib/db/writes';
import { emailBudget, isEmailConfigured, sendMail } from '@/lib/email/mailer';
import { emailChanged, test } from '@/lib/email/templates';
import { fail, ok } from '@/lib/result';
import { changeEmailSchema, sendTestEmailSchema, updateProfileNameSchema } from '@/lib/validation/settings';
import { ownerAction, staffAction } from '@/server/action-kit';
import { loadBranding } from '@/server/services/email-templates';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

export const updateProfileName = staffAction(updateProfileNameSchema, async ({ input, staff: me }) => {
  if (input.name === me.name) return ok(null);
  const db = getDb();
  await runBatch(db, [
    db.update(staff).set({ name: input.name }).where(eq(staff.id, me.id)),
    auditStmt(db, {
      courseId: null,
      actorType: 'staff',
      actorId: me.id,
      action: 'account.name',
      summary: 'Changed own name.',
    }),
  ]);
  return ok(null);
});

export const changeEmail = staffAction(changeEmailSchema, async ({ input, staff: me }) => {
  const db = getDb();
  const account = (await db.select().from(staff).where(eq(staff.id, me.id)).limit(1))[0];
  if (!account) return fail('Please sign in again.');
  if (input.newEmail === account.email) return fail('That is already your email.', { newEmail: 'That is already your email.' });

  // The current password is a login-style check, so it shares the sign-in limits.
  const key = `login:acct:staff:${me.id}`;
  const ip = await clientIp();
  const ipKey = ip === null ? null : `login:ip:${ip}`;
  const checks = [await rateLimit(key, 10, 15 * MINUTE_MS), await rateLimit(`${key}:day`, 50, DAY_MS)];
  if (ipKey !== null) checks.push(await rateLimit(ipKey, 100, 15 * MINUTE_MS));
  const blocked = checks.filter((check) => !check.allowed);
  if (blocked.length > 0) {
    const minutes = Math.max(1, Math.ceil(Math.max(...blocked.map((check) => check.retryAfterMs)) / MINUTE_MS));
    return fail(`Too many attempts. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`);
  }
  const valid = account.passwordHash ? await verifyPassword(input.currentPassword, account.passwordHash) : await verifyDummy(input.currentPassword);
  if (!valid) return fail('Check the highlighted fields.', { currentPassword: 'Current password is incorrect.' });
  await clearRateLimit(key);
  await clearRateLimit(`${key}:day`);
  if (ipKey !== null) await decrementRateLimit(ipKey);

  const taken = await db.select({ id: staff.id }).from(staff).where(eq(staff.email, input.newEmail)).limit(1);
  if (taken.length > 0) return fail('That email already has an account.', { newEmail: 'That email already has an account.' });

  const oldEmail = account.email;
  await runBatch(db, [
    db.update(staff).set({ email: input.newEmail }).where(eq(staff.id, me.id)),
    auditStmt(db, {
      courseId: null,
      actorType: 'staff',
      actorId: me.id,
      action: 'account.email',
      summary: JSON.stringify({ from: oldEmail, to: input.newEmail }),
    }),
  ]);
  await destroyOtherSessions();

  if (isEmailConfigured()) {
    const content = emailChanged({ branding: await loadBranding(), name: account.name, newEmail: input.newEmail });
    // A failed notice does not undo the change. sendMail records the failure in the email log.
    await sendMail({ to: oldEmail, ...content }, { courseId: null, kind: 'notice' });
  }
  return ok(null);
});

export const sendTestEmail = ownerAction(sendTestEmailSchema, async ({ staff: me }) => {
  if (!isEmailConfigured()) return fail('Email is not set up.');
  const budget = await emailBudget();
  if (budget.remaining < 1) return fail('Daily email limit reached.');
  const content = test({ branding: await loadBranding(), name: me.name });
  const result = await sendMail({ to: me.email, ...content }, { courseId: null, kind: 'test' });
  if (!result.ok) return fail(result.error ?? 'Could not send the test email.');
  return ok({ sentTo: me.email });
});
