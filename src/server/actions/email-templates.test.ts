import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSession } from '@/lib/auth/session';
import { addStaff, pointAppAtDb, restoreApp, snapshotEnv, TestCookieJar } from '@/lib/auth/test-kit';
import { appSettings, auditLog, authSessions, emailLog } from '@/lib/db/schema';
import { DEFAULT_TEMPLATES } from '@/lib/email-templates/model';
import { createTestDb, type TestDb } from '@/test/db';
import { loadBranding, loadEmailTemplates, EMAIL_TEMPLATES_KEY } from '@/server/services/email-templates';
import { sendTestEmail } from './account';
import { resetEmailTemplate, saveEmailBranding, saveEmailTemplate, sendTestTemplate } from './email-templates';

const holder = vi.hoisted(() => ({ jar: null as unknown }));
const mail = vi.hoisted(() => ({ sendMail: vi.fn<(options: Record<string, unknown>) => Promise<unknown>>(), close: vi.fn<() => void>() }));

vi.mock('next/headers', async () => {
  const kit = await import('@/lib/auth/test-kit');
  const jar = new kit.TestCookieJar();
  holder.jar = jar;
  return { cookies: async () => jar, headers: async () => ({ get: () => null }) };
});
const revalidate = vi.hoisted(() => vi.fn<(path: string) => void>());
vi.mock('next/cache', () => ({ revalidatePath: revalidate }));
vi.mock('next/navigation', async () => {
  const kit = await import('@/lib/auth/test-kit');
  return {
    redirect: (target: string): never => {
      throw new kit.TestNavigation('redirect', target);
    },
    notFound: (): never => {
      throw new kit.TestNavigation('not-found', null);
    },
    unstable_rethrow: (error: unknown): void => {
      if (error instanceof kit.TestNavigation) throw error;
    },
  };
});
vi.mock('nodemailer', () => ({ createTransport: () => ({ sendMail: mail.sendMail, close: mail.close }) }));

const ENV_NAMES = ['DATABASE_URL', 'TURSO_DATABASE_URL', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM', 'APP_URL', 'EMAIL_DAILY_LIMIT'];
const SMTP = { SMTP_HOST: 'smtp.example.test', SMTP_USER: 'portal@example.test', SMTP_PASS: 'fake-pass', APP_URL: 'https://portal.example.test' };
const GOOD = { kind: 'marks', subject: 'Marks for {item}', body: 'Hi {first_name},\n\nYou got {mark}.\n\n{details}\n\n{button}\n\n{teacher}' } as const;

describe('email template actions', () => {
  let testDb: TestDb;
  const previous = snapshotEnv(ENV_NAMES);

  function jar(): TestCookieJar {
    if (!(holder.jar instanceof TestCookieJar)) throw new Error('jar missing');
    return holder.jar;
  }
  async function signInAs(role: 'owner' | 'assistant', overrides: Parameters<typeof addStaff>[1] = {}) {
    const person = await addStaff(testDb.db, { role, ...overrides });
    await createSession('staff', person.id, { persistent: false });
    return person;
  }
  async function stored(): Promise<unknown> {
    const rows = await testDb.db.select().from(appSettings).where(eq(appSettings.key, EMAIL_TEMPLATES_KEY));
    return rows[0]?.value;
  }

  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => {
    await testDb.cleanup();
  });
  beforeEach(async () => {
    for (const name of ENV_NAMES.slice(2)) delete process.env[name];
    pointAppAtDb(testDb.url, SMTP);
    jar().clear();
    revalidate.mockClear();
    mail.sendMail.mockReset();
    mail.sendMail.mockResolvedValue({});
    await testDb.db.delete(authSessions);
    await testDb.db.delete(auditLog);
    await testDb.db.delete(appSettings);
    await testDb.db.delete(emailLog);
  });
  afterEach(() => restoreApp(previous));

  it('saves a template, audits the kind only and revalidates the page', async () => {
    await signInAs('owner');
    const result = await saveEmailTemplate(GOOD);
    expect(result).toEqual({ ok: true, data: { custom: true } });
    expect(await stored()).toEqual({ marks: { subject: GOOD.subject, body: GOOD.body } });
    expect(revalidate).toHaveBeenCalledWith('/settings/emails');
    const audits = await testDb.db.select().from(auditLog);
    expect(audits.map((a) => a.action)).toEqual(['settings.email_template.update']);
    expect(audits[0]?.summary).toBe(JSON.stringify({ kind: 'marks' }));
    expect(audits[0]?.summary).not.toContain('Hi {first_name}');
  });

  it('keeps the other emails when one is saved and does not store a version equal to the default', async () => {
    await signInAs('owner');
    await saveEmailTemplate(GOOD);
    await saveEmailTemplate({ kind: 'report', subject: 'Report', body: 'Hello\n\n{details}\n\n{button}' });
    expect(Object.keys((await stored()) as object).sort()).toEqual(['marks', 'report']);
    const back = await saveEmailTemplate({ kind: 'marks', ...DEFAULT_TEMPLATES.marks });
    expect(back).toEqual({ ok: true, data: { custom: false } });
    expect(Object.keys((await stored()) as object)).toEqual(['report']);
  });

  it('refuses an unknown placeholder with a field error and stores nothing', async () => {
    await signInAs('owner');
    const result = await saveEmailTemplate({ kind: 'marks', subject: 'Hi {foo}', body: 'Hello {bar}' });
    expect(result).toEqual({
      ok: false,
      error: 'Check the highlighted fields.',
      fieldErrors: { subject: 'Unknown placeholder: {foo}.', body: 'Unknown placeholder: {bar}.' },
    });
    expect(await stored()).toBeUndefined();
  });

  it('refuses over-long text and bad input', async () => {
    await signInAs('owner');
    expect((await saveEmailTemplate({ ...GOOD, subject: 'a'.repeat(201) })).ok).toBe(false);
    expect((await saveEmailTemplate({ ...GOOD, body: 'a'.repeat(5001) })).ok).toBe(false);
    expect((await saveEmailTemplate({ kind: 'nope', subject: 's', body: 'b' })).ok).toBe(false);
    expect((await saveEmailTemplate(null)).ok).toBe(false);
    expect(await stored()).toBeUndefined();
  });

  it('is owner only', async () => {
    await signInAs('assistant');
    expect(await saveEmailTemplate(GOOD)).toEqual({ ok: false, error: 'You do not have access to this.' });
    expect(await resetEmailTemplate({ kind: 'marks' })).toEqual({ ok: false, error: 'You do not have access to this.' });
    expect((await saveEmailBranding({ header: 'x', footer: 'y' })).ok).toBe(false);
    expect((await sendTestTemplate({ ...GOOD, header: '', footer: '' })).ok).toBe(false);
    expect(await stored()).toBeUndefined();
    expect(mail.sendMail).not.toHaveBeenCalled();
  });

  it('resets one email', async () => {
    await signInAs('owner');
    await saveEmailTemplate(GOOD);
    await saveEmailTemplate({ kind: 'report', subject: 'Report', body: 'Hello\n\n{details}\n\n{button}' });
    expect(await resetEmailTemplate({ kind: 'marks' })).toEqual({ ok: true, data: null });
    expect(Object.keys((await stored()) as object)).toEqual(['report']);
    const actions = (await testDb.db.select().from(auditLog)).map((a) => a.action);
    expect(actions).toContain('settings.email_template.reset');
    expect(await resetEmailTemplate({ kind: 'other' })).toMatchObject({ ok: false });
  });

  it('saves the banner and footer, and an empty or default value is not stored', async () => {
    await signInAs('owner');
    expect(await saveEmailBranding({ header: ' My class ', footer: 'Please do not reply.' })).toEqual({ ok: true, data: { custom: true } });
    expect(await stored()).toEqual({ header: 'My class', footer: 'Please do not reply.' });
    expect(await loadBranding()).toEqual({ header: 'My class', footer: 'Please do not reply.' });
    expect(await saveEmailBranding({ header: '', footer: 'Sent from Course Portal.' })).toEqual({ ok: true, data: { custom: false } });
    expect(await stored()).toEqual({});
    expect(await loadBranding()).toEqual({ header: 'Course Portal', footer: 'Sent from Course Portal.' });
    expect((await saveEmailBranding({ header: 'a'.repeat(81), footer: '' })).ok).toBe(false);
    expect((await saveEmailBranding({ header: '', footer: 'b'.repeat(301) })).ok).toBe(false);
  });

  it('the fixed test email uses the saved banner and footer', async () => {
    await signInAs('owner');
    await saveEmailBranding({ header: 'My class', footer: 'Please do not reply.' });
    expect((await sendTestEmail({})).ok).toBe(true);
    const sent = mail.sendMail.mock.calls[0]?.[0];
    expect(sent?.subject).toBe('Test email from Course Portal');
    expect(String(sent?.html)).toContain('My class');
    expect(String(sent?.text)).toContain('Please do not reply.');
    expect(String(sent?.html)).not.toMatch(/BRAC|University/);
  });

  it('loads defaults when the stored value is bad', async () => {
    for (const bad of ['text', 5, [1], 'null', { marks: 'x', header: 3 }, { marks: { subject: 'Hi {foo}', body: 'b' } }]) {
      await testDb.db.delete(appSettings);
      await testDb.db.insert(appSettings).values({ key: EMAIL_TEMPLATES_KEY, value: bad, updatedAt: new Date() });
      expect(await loadEmailTemplates()).toEqual({});
    }
  });

  it('sends the draft with sample data to the owner only, with kind test in the email log', async () => {
    const owner = await signInAs('owner', { name: 'Dr. Owner Example', email: 'owner@example.test' });
    const result = await sendTestTemplate({ ...GOOD, header: 'Draft banner', footer: '' });
    expect(result).toEqual({ ok: true, data: { sentTo: 'owner@example.test' } });
    expect(mail.sendMail).toHaveBeenCalledTimes(1);
    const sent = mail.sendMail.mock.calls[0]?.[0];
    expect(sent?.to).toBe('owner@example.test');
    expect(sent?.subject).toBe('[Test] Marks for Midterm');
    expect(String(sent?.text)).toContain('Hi Ayesha,');
    expect(String(sent?.text)).toContain('You got 25 out of 30.');
    expect(String(sent?.text)).toContain('Total: 25 out of 30\nWeighted: 20.83 out of 25');
    expect(String(sent?.text)).toContain('Dr. Owner Example');
    expect(String(sent?.html)).toContain('Draft banner');
    expect(String(sent?.text)).toContain('Sent from Course Portal.');
    const logs = await testDb.db.select().from(emailLog);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ kind: 'test', toEmail: 'owner@example.test', status: 'sent', courseId: null });
    expect(await stored()).toBeUndefined();
    expect(owner.id).toBeTruthy();
  });

  it('refuses a test when the draft is invalid, email is not set up or the daily limit is reached', async () => {
    await signInAs('owner');
    expect(await sendTestTemplate({ ...GOOD, body: 'Hello {nope}', header: '', footer: '' })).toMatchObject({ ok: false, fieldErrors: { body: 'Unknown placeholder: {nope}.' } });
    expect(mail.sendMail).not.toHaveBeenCalled();

    pointAppAtDb(testDb.url, { EMAIL_DAILY_LIMIT: '1' });
    expect((await sendTestTemplate({ ...GOOD, header: '', footer: '' })).ok).toBe(true);
    expect(await sendTestTemplate({ ...GOOD, header: '', footer: '' })).toEqual({ ok: false, error: 'Daily email limit reached.' });
    expect(mail.sendMail).toHaveBeenCalledTimes(1);

    for (const name of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'EMAIL_DAILY_LIMIT']) delete process.env[name];
    pointAppAtDb(testDb.url);
    expect(await sendTestTemplate({ ...GOOD, header: '', footer: '' })).toEqual({ ok: false, error: 'Email is not set up.' });
  });
});
