'use server';

import { createHash, randomBytes } from 'node:crypto';
import { and, eq, isNull, like, ne, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect, unstable_rethrow } from 'next/navigation';
import { after } from 'next/server';
import { z } from 'zod';
import { audit, auditStmt } from '@/lib/audit';
import { checkPasswordRules, hashPassword, verifyDummy, verifyPassword } from '@/lib/auth/password';
import { clearRateLimit, clientIp, decrementRateLimit, rateLimit } from '@/lib/auth/rate-limit';
import { createSession, destroyAllSessions, destroySession, getCurrentUser, type UserType } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { authSessions, passwordResets, rateLimits, staff, students } from '@/lib/db/schema';
import { runBatch, type Stmt } from '@/lib/db/writes';
import { appLink, emailLinksEnabled, isEmailConfigured, sendMail } from '@/lib/email/mailer';
import { resetLink } from '@/lib/email/templates';
import { newId } from '@/lib/ids';
import { fail, ok, type ActionResult } from '@/lib/result';
import { routes } from '@/lib/routes';
import { isValidEmail, normalizeEmail, normalizeStudentCode } from '@/lib/students';
import { fieldErrorsOf } from '@/server/action-kit';
import { loadBranding } from '@/server/services/email-templates';

export type AuthFormState = {
  error?: string;
  message?: string;
  fieldErrors?: Record<string, string>;
  done?: boolean;
};

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const RESET_TOKEN_TTL_MS = 30 * MINUTE_MS;
const MAX_PASSWORD_INPUT = 1024;

const RESET_GENERIC = 'If that email has an account, a reset link is on its way.';
const SOMETHING_WRONG = 'Something went wrong. Try again.';
const BAD_LINK = 'This reset link is invalid or has expired. Request a new one.';

function formString(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function homeFor(type: UserType, mustChangePassword: boolean): string {
  if (mustChangePassword) return routes.accountPassword();
  return type === 'staff' ? routes.dashboard() : routes.me();
}

function signInPageFor(type: UserType): string {
  return type === 'staff' ? routes.staffLogin() : routes.home();
}

// ---- Rate limit helpers ----

function accountKey(type: UserType, userId: string): string {
  return `login:acct:${type}:${userId}`;
}

type LimitCheck = { blocked: false; ipKey: string | null } | { blocked: true; message: string };

function tooMany(retryAfterMs: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterMs / MINUTE_MS));
  return `Too many attempts. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`;
}

/** Reserves every key before the password is checked, so a flood of guesses is cut off without running scrypt. */
async function reserveLoginAttempt(baseKey: string, withDayLimit: boolean): Promise<LimitCheck> {
  const ip = await clientIp();
  const ipKey = ip === null ? null : `login:ip:${ip}`;
  const checks = [await rateLimit(baseKey, 10, 15 * MINUTE_MS)];
  if (withDayLimit) checks.push(await rateLimit(`${baseKey}:day`, 50, DAY_MS));
  if (ipKey !== null) checks.push(await rateLimit(ipKey, 100, 15 * MINUTE_MS));
  const blocked = checks.filter((check) => !check.allowed);
  if (blocked.length > 0) return { blocked: true, message: tooMany(Math.max(...blocked.map((c) => c.retryAfterMs))) };
  return { blocked: false, ipKey };
}

async function releaseLoginAttempt(type: UserType, userId: string, ipKey: string | null): Promise<void> {
  const key = accountKey(type, userId);
  await clearRateLimit(key);
  await clearRateLimit(`${key}:day`);
  if (ipKey !== null) await decrementRateLimit(ipKey);
}

// ---- Sign in ----

type SignInOutcome = { redirectTo: string } | { state: AuthFormState };

const signInStudentSchema = z.object({
  identifier: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(MAX_PASSWORD_INPUT),
  remember: z.boolean(),
});

const signInStaffSchema = z.object({
  email: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(MAX_PASSWORD_INPUT),
});

async function attemptStudentSignIn(identifier: string, password: string, remember: boolean): Promise<SignInOutcome> {
  const db = getDb();
  const wrong: SignInOutcome = { state: { error: 'ID, email or password is incorrect.' } };
  const normalized = identifier.includes('@') ? normalizeEmail(identifier) : normalizeStudentCode(identifier);
  if (normalized === null) return wrong;
  const rows = await db
    .select()
    .from(students)
    .where(identifier.includes('@') ? eq(students.email, normalized) : eq(students.studentCode, normalized))
    .limit(1);
  const account = rows[0];

  const limit = await reserveLoginAttempt(account ? accountKey('student', account.id) : `login:id:${normalized}`, account !== undefined);
  if (limit.blocked) return { state: { error: limit.message } };

  const valid = account?.passwordHash ? await verifyPassword(password, account.passwordHash) : await verifyDummy(password);
  if (!account || !valid) return wrong;

  await releaseLoginAttempt('student', account.id, limit.ipKey);
  await createSession('student', account.id, { persistent: remember });
  return { redirectTo: homeFor('student', account.mustChangePassword) };
}

async function attemptStaffSignIn(rawEmail: string, password: string): Promise<SignInOutcome> {
  const db = getDb();
  const wrong: SignInOutcome = { state: { error: 'Email or password is incorrect.' } };
  const email = normalizeEmail(rawEmail);
  if (email === null) return wrong;
  const account = (await db.select().from(staff).where(eq(staff.email, email)).limit(1))[0];

  const limit = await reserveLoginAttempt(account ? accountKey('staff', account.id) : `login:id:${email}`, account !== undefined);
  if (limit.blocked) return { state: { error: limit.message } };

  const valid = account ? await verifyPassword(password, account.passwordHash) : await verifyDummy(password);
  const allowed = account !== undefined && valid && account.active;
  if (!account || !allowed) {
    // The summary never holds the typed email, so a password typed into the wrong box is not logged.
    await audit({
      courseId: null,
      actorType: 'staff',
      actorId: account?.id ?? null,
      action: 'auth.signin_failed',
      summary: !account ? 'Unknown email.' : valid ? 'Inactive account.' : 'Wrong password.',
    });
    return wrong;
  }

  await releaseLoginAttempt('staff', account.id, limit.ipKey);
  await createSession('staff', account.id, { persistent: true });
  await audit({ courseId: null, actorType: 'staff', actorId: account.id, action: 'auth.signin', summary: 'Signed in.' });
  return { redirectTo: homeFor('staff', account.mustChangePassword) };
}

export async function signInStudent(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = signInStudentSchema.safeParse({
    identifier: formString(formData, 'identifier'),
    password: formString(formData, 'password'),
    remember: formData.get('remember') !== null && formString(formData, 'remember') !== 'off',
  });
  if (!parsed.success) {
    return { error: 'Enter your email or student ID and your password.', fieldErrors: fieldErrorsOf(parsed.error) };
  }
  let outcome: SignInOutcome;
  try {
    outcome = await attemptStudentSignIn(parsed.data.identifier, parsed.data.password, parsed.data.remember);
  } catch (error) {
    unstable_rethrow(error);
    console.error('Student sign in failed', error);
    return { error: SOMETHING_WRONG };
  }
  if ('state' in outcome) return outcome.state;
  redirect(outcome.redirectTo);
}

export async function signInStaff(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = signInStaffSchema.safeParse({
    email: formString(formData, 'email'),
    password: formString(formData, 'password'),
  });
  if (!parsed.success) {
    return { error: 'Enter your email and your password.', fieldErrors: fieldErrorsOf(parsed.error) };
  }
  let outcome: SignInOutcome;
  try {
    outcome = await attemptStaffSignIn(parsed.data.email, parsed.data.password);
  } catch (error) {
    unstable_rethrow(error);
    console.error('Staff sign in failed', error);
    return { error: SOMETHING_WRONG };
  }
  if ('state' in outcome) return outcome.state;
  redirect(outcome.redirectTo);
}

// ---- Sign out ----

export async function signOut(formData: FormData): Promise<void> {
  void formData;
  let target: string = routes.home();
  try {
    const user = await getCurrentUser();
    if (user) target = signInPageFor(user.type);
    await destroySession();
  } catch (error) {
    unstable_rethrow(error);
    console.error('Sign out failed', error);
  }
  redirect(target);
}

export async function signOutAllDevices(formData: FormData): Promise<void> {
  void formData;
  let target: string = routes.home();
  try {
    const user = await getCurrentUser();
    if (user) {
      target = signInPageFor(user.type);
      const userId = user.type === 'staff' ? user.staff.id : user.student.id;
      await destroyAllSessions(user.type, userId);
      await audit({
        courseId: null,
        actorType: user.type,
        actorId: userId,
        action: 'auth.signout_all',
        summary: 'Signed out of all devices.',
      });
    }
    await destroySession();
  } catch (error) {
    unstable_rethrow(error);
    console.error('Sign out of all devices failed', error);
  }
  redirect(target);
}

// ---- Password reset ----

const resetRequestSchema = z.object({
  email: z.string().trim().max(254).refine((value) => isValidEmail(value.toLowerCase()), 'Enter a valid email address.'),
  userType: z.enum(['staff', 'student']),
});

async function sendResetEmail(userType: UserType, email: string): Promise<void> {
  try {
    const db = getDb();
    let account: { id: string; name: string; studentId: string | null } | undefined;
    if (userType === 'staff') {
      const row = (await db.select().from(staff).where(and(eq(staff.email, email), eq(staff.active, true))).limit(1))[0];
      account = row ? { id: row.id, name: row.name, studentId: null } : undefined;
    } else {
      const row = (await db.select().from(students).where(eq(students.email, email)).limit(1))[0];
      account = row ? { id: row.id, name: row.name, studentId: row.id } : undefined;
    }
    if (!account) return;
    if (!(await rateLimit('reset:global', 50, DAY_MS)).allowed) return;

    const token = randomBytes(32).toString('base64url');
    const now = new Date();
    await runBatch(db, [
      db.delete(passwordResets).where(and(eq(passwordResets.userType, userType), eq(passwordResets.userId, account.id), isNull(passwordResets.usedAt))),
      db.insert(passwordResets).values({
        id: newId(),
        userType,
        userId: account.id,
        tokenHash: sha256Hex(token),
        expiresAt: new Date(now.getTime() + RESET_TOKEN_TTL_MS),
        createdAt: now,
      }),
    ]);
    const link = appLink(userType === 'staff' ? routes.staffReset(token) : routes.reset(token));
    if (link === null) return;
    const content = resetLink({ branding: await loadBranding(), name: account.name, link, minutes: RESET_TOKEN_TTL_MS / MINUTE_MS });
    await sendMail({ to: email, ...content, studentId: account.studentId }, { courseId: null, kind: 'reset' });
    await audit({
      courseId: null,
      actorType: 'system',
      actorId: null,
      action: 'password.reset_requested',
      summary: JSON.stringify({ userType, userId: account.id }),
    });
  } catch (error) {
    console.error('Password reset email failed', error);
  }
}

export async function requestPasswordReset(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = resetRequestSchema.safeParse({ email: formString(formData, 'email'), userType: formString(formData, 'userType') });
  if (!parsed.success) {
    return { error: 'Enter a valid email address.', fieldErrors: fieldErrorsOf(parsed.error) };
  }
  const { userType } = parsed.data;
  const email = normalizeEmail(parsed.data.email);
  if (email === null) return { error: 'Enter a valid email address.' };
  if (!isEmailConfigured() || !emailLinksEnabled()) {
    return {
      error:
        userType === 'staff'
          ? 'Email is not set up here, so reset links cannot be sent. Run "npm run reset-owner" or ask the owner to reset your password.'
          : 'Email is not set up here, so reset links cannot be sent. Ask your teacher to reset your password.',
    };
  }
  try {
    const ip = await clientIp();
    const checks = [
      await rateLimit(`reset:email:${email}`, 3, HOUR_MS),
      await rateLimit(`reset:email:${email}:day`, 5, DAY_MS),
    ];
    if (ip !== null) checks.push(await rateLimit(`reset:ip:${ip}`, 10, HOUR_MS));
    if (checks.every((check) => check.allowed)) {
      // Everything that depends on whether the account exists runs after the response.
      after(() => sendResetEmail(userType, email));
    }
  } catch (error) {
    unstable_rethrow(error);
    console.error('Password reset request failed', error);
    return { error: SOMETHING_WRONG };
  }
  return { done: true, message: RESET_GENERIC };
}

const resetPasswordSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{20,128}$/),
  userType: z.enum(['staff', 'student']),
  password: z.string().min(1, 'Enter a new password.').max(MAX_PASSWORD_INPUT),
  confirm: z.string(),
});

type ResetTarget = { userType: UserType; userId: string; studentCode: string | null; email: string | null };

async function findResetTarget(tokenHash: string, userType: UserType): Promise<ResetTarget | null> {
  const db = getDb();
  const now = new Date();
  const row = (
    await db
      .select()
      .from(passwordResets)
      .where(and(eq(passwordResets.tokenHash, tokenHash), isNull(passwordResets.usedAt)))
      .limit(1)
  )[0];
  if (!row || row.expiresAt.getTime() <= now.getTime() || row.userType !== userType) return null;
  if (row.userType === 'staff') {
    const account = (await db.select().from(staff).where(eq(staff.id, row.userId)).limit(1))[0];
    if (!account || !account.active) return null;
    return { userType: 'staff', userId: account.id, studentCode: null, email: account.email };
  }
  const account = (await db.select().from(students).where(eq(students.id, row.userId)).limit(1))[0];
  if (!account) return null;
  return { userType: 'student', userId: account.id, studentCode: account.studentCode, email: account.email };
}

type ResetOutcome = { redirectTo: string } | { state: AuthFormState };

async function completeReset(token: string, userType: UserType, password: string, confirm: string): Promise<ResetOutcome> {
  const db = getDb();
  if (password !== confirm) {
    return { state: { error: 'Check the highlighted fields.', fieldErrors: { confirm: 'Passwords do not match.' } } };
  }
  const tokenHash = sha256Hex(token);
  const target = await findResetTarget(tokenHash, userType);
  if (target === null) return { state: { error: BAD_LINK } };
  // Rules first, so a weak password does not use up the link.
  const ruleError = checkPasswordRules(password, { role: userType, studentCode: target.studentCode, email: target.email });
  if (ruleError !== null) return { state: { error: 'Check the highlighted fields.', fieldErrors: { password: ruleError } } };

  const passwordHash = await hashPassword(password);
  const now = Date.now();
  const consumed = await db.all<{ user_type: string; user_id: string }>(sql`
    UPDATE password_resets SET used_at = ${now}
    WHERE token_hash = ${tokenHash} AND used_at IS NULL AND expires_at > ${now}
    RETURNING user_type, user_id
  `);
  const claimed = consumed[0];
  if (consumed.length !== 1 || !claimed || claimed.user_type !== target.userType || claimed.user_id !== target.userId) {
    return { state: { error: BAD_LINK } };
  }

  const stmts: Stmt[] = [
    target.userType === 'staff'
      ? db.update(staff).set({ passwordHash, mustChangePassword: false }).where(eq(staff.id, target.userId))
      : db
          .update(students)
          .set({ passwordHash, passwordSetAt: new Date(now), mustChangePassword: false })
          .where(eq(students.id, target.userId)),
    db.delete(authSessions).where(and(eq(authSessions.userType, target.userType), eq(authSessions.userId, target.userId))),
    db.delete(rateLimits).where(like(rateLimits.key, `${accountKey(target.userType, target.userId)}%`)),
    auditStmt(db, {
      courseId: null,
      actorType: target.userType,
      actorId: target.userId,
      action: 'password.reset',
      summary: 'Password reset with an emailed link.',
    }),
  ];
  await runBatch(db, stmts);
  await createSession(target.userType, target.userId, { persistent: false });
  return { redirectTo: homeFor(target.userType, false) };
}

export async function resetPassword(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = resetPasswordSchema.safeParse({
    token: formString(formData, 'token'),
    userType: formString(formData, 'userType'),
    password: formString(formData, 'password'),
    confirm: formString(formData, 'confirm'),
  });
  if (!parsed.success) {
    const fieldErrors = fieldErrorsOf(parsed.error);
    if (fieldErrors.token !== undefined || fieldErrors.userType !== undefined) return { error: BAD_LINK };
    return { error: 'Check the highlighted fields.', fieldErrors };
  }
  let outcome: ResetOutcome;
  try {
    outcome = await completeReset(parsed.data.token, parsed.data.userType, parsed.data.password, parsed.data.confirm);
  } catch (error) {
    unstable_rethrow(error);
    console.error('Password reset failed', error);
    return { error: SOMETHING_WRONG };
  }
  if ('state' in outcome) return outcome.state;
  redirect(outcome.redirectTo);
}

// ---- Change password (works while must_change_password is true) ----

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password.').max(MAX_PASSWORD_INPUT),
    newPassword: z.string().min(1, 'Enter a new password.').max(MAX_PASSWORD_INPUT),
    confirmPassword: z.string(),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  });

export async function changePassword(input: unknown): Promise<ActionResult<{ redirectTo: string }>> {
  try {
    const user = await getCurrentUser();
    if (user === null) return fail('Please sign in again.');
    const parsed = changePasswordSchema.safeParse(input);
    if (!parsed.success) return fail('Check the highlighted fields.', fieldErrorsOf(parsed.error));
    const { currentPassword, newPassword } = parsed.data;

    const db = getDb();
    const type = user.type;
    const userId = user.type === 'staff' ? user.staff.id : user.student.id;
    const account =
      user.type === 'staff'
        ? (await db.select().from(staff).where(eq(staff.id, userId)).limit(1))[0]
        : (await db.select().from(students).where(eq(students.id, userId)).limit(1))[0];
    if (!account) return fail('Please sign in again.');

    const limit = await reserveLoginAttempt(accountKey(type, userId), true);
    if (limit.blocked) return fail(limit.message);
    const valid = account.passwordHash ? await verifyPassword(currentPassword, account.passwordHash) : await verifyDummy(currentPassword);
    if (!valid) return fail('Check the highlighted fields.', { currentPassword: 'Current password is incorrect.' });

    const ruleError = checkPasswordRules(newPassword, {
      role: type,
      studentCode: user.type === 'student' ? user.student.studentCode : null,
      email: account.email,
    });
    if (ruleError !== null) return fail('Check the highlighted fields.', { newPassword: ruleError });
    if (newPassword === currentPassword) {
      return fail('Check the highlighted fields.', { newPassword: 'Choose a password you have not used here.' });
    }

    const passwordHash = await hashPassword(newPassword);
    await runBatch(db, [
      type === 'staff'
        ? db.update(staff).set({ passwordHash, mustChangePassword: false }).where(eq(staff.id, userId))
        : db.update(students).set({ passwordHash, passwordSetAt: new Date(), mustChangePassword: false }).where(eq(students.id, userId)),
      db
        .delete(authSessions)
        .where(and(eq(authSessions.userType, type), eq(authSessions.userId, userId), ne(authSessions.id, user.sessionId))),
      auditStmt(db, {
        courseId: null,
        actorType: type,
        actorId: userId,
        action: 'password.change',
        summary: 'Changed own password.',
      }),
    ]);
    await releaseLoginAttempt(type, userId, limit.ipKey);
    revalidatePath('/', 'layout');
    return ok({ redirectTo: homeFor(type, false) });
  } catch (error) {
    unstable_rethrow(error);
    console.error('Change password failed', error);
    return fail(SOMETHING_WRONG);
  }
}
