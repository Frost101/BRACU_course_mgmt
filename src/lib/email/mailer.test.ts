import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { emailLog } from '@/lib/db/schema';
import { newId } from '@/lib/ids';
import { addStudent, pointAppAtDb, restoreApp, snapshotEnv } from '@/lib/auth/test-kit';
import { createTestDb, type TestDb } from '@/test/db';
import {
  appLink,
  classifyMailError,
  emailBudget,
  emailLinksEnabled,
  isEmailConfigured,
  sendMail,
  sendMany,
  type OutgoingMessage,
} from './mailer';

const mail = vi.hoisted(() => ({
  sendMail: vi.fn<(options: Record<string, unknown>) => Promise<unknown>>(),
  close: vi.fn<() => void>(),
  createTransport: vi.fn<(options: Record<string, unknown>) => unknown>(),
}));

vi.mock('nodemailer', () => ({
  createTransport: (options: Record<string, unknown>) => {
    mail.createTransport(options);
    return { sendMail: mail.sendMail, close: mail.close };
  },
}));

const SMTP = { SMTP_HOST: 'smtp.example.test', SMTP_USER: 'portal@example.test', SMTP_PASS: 'fake-pass', SMTP_PORT: '587' };
const ENV_NAMES = ['DATABASE_URL', 'TURSO_DATABASE_URL', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_PORT', 'SMTP_FROM', 'APP_URL', 'EMAIL_DAILY_LIMIT', 'VERCEL_PROJECT_PRODUCTION_URL'];

function message(to: string, extra: Partial<OutgoingMessage> = {}): OutgoingMessage {
  return { to, subject: `Hello ${to}`, html: '<p>Hi</p>', text: 'Hi', ...extra };
}

function smtpError(fields: Record<string, string | number>): Error {
  return Object.assign(new Error('raw smtp reply with secret@example.test'), fields);
}

describe('mailer', () => {
  let testDb: TestDb;
  const previous = snapshotEnv(ENV_NAMES);

  function configure(extra: Record<string, string> = {}, withSmtp = true) {
    for (const name of ENV_NAMES.slice(2)) delete process.env[name];
    pointAppAtDb(testDb.url, { ...(withSmtp ? SMTP : {}), ...extra });
  }

  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => {
    await testDb.cleanup();
  });
  beforeEach(async () => {
    mail.sendMail.mockReset();
    mail.sendMail.mockResolvedValue({ messageId: 'x' });
    mail.close.mockReset();
    mail.createTransport.mockReset();
    await testDb.db.delete(emailLog);
    configure();
  });
  afterEach(() => {
    restoreApp(previous);
  });

  describe('configuration', () => {
    it('reports whether SMTP is set up', () => {
      expect(isEmailConfigured()).toBe(true);
      configure({}, false);
      expect(isEmailConfigured()).toBe(false);
    });

    it('builds links only from APP_URL and never from request data', () => {
      configure({}, true);
      expect(emailLinksEnabled()).toBe(false);
      expect(appLink('/reset?token=abc')).toBeNull();
      configure({ APP_URL: 'https://portal.example.test/' });
      expect(emailLinksEnabled()).toBe(true);
      expect(appLink('/reset?token=abc')).toBe('https://portal.example.test/reset?token=abc');
      expect(appLink('me')).toBe('https://portal.example.test/me');
    });
  });

  describe('classifyMailError', () => {
    it('treats 4xx replies as retryable and 5xx as final', () => {
      expect(classifyMailError(smtpError({ responseCode: 451 }))).toMatchObject({ retryable: true, connection: false });
      expect(classifyMailError(smtpError({ responseCode: 421 })).retryable).toBe(true);
      expect(classifyMailError(smtpError({ responseCode: 550 }))).toMatchObject({ retryable: false });
    });

    it('treats connection errors as retryable', () => {
      for (const code of ['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'ECONNREFUSED', 'ENOTFOUND']) {
        expect(classifyMailError(smtpError({ code }))).toMatchObject({ retryable: true, connection: true });
      }
    });

    it('treats sign-in failures and unknown errors as final, with short safe text', () => {
      const auth = classifyMailError(smtpError({ code: 'EAUTH', responseCode: 535 }));
      expect(auth.retryable).toBe(false);
      const unknown = classifyMailError(new Error('boom secret@example.test'));
      expect(unknown).toMatchObject({ retryable: false, connection: false });
      expect(JSON.stringify([auth, unknown])).not.toContain('secret@example.test');
      expect(classifyMailError('plain string').retryable).toBe(false);
    });
  });

  describe('sendMany', () => {
    it('fails every message without contacting SMTP when email is not set up', async () => {
      configure({}, false);
      const results = await sendMany([message('a@example.test'), message('b@example.test')], { courseId: null, kind: 'test' });
      expect(results).toEqual([
        { to: 'a@example.test', ok: false, error: 'Email is not set up.', retryable: false },
        { to: 'b@example.test', ok: false, error: 'Email is not set up.', retryable: false },
      ]);
      expect(mail.createTransport).not.toHaveBeenCalled();
      expect(mail.sendMail).not.toHaveBeenCalled();
    });

    it('returns an empty list for no messages', async () => {
      expect(await sendMany([], { courseId: null, kind: 'test' })).toEqual([]);
      expect(mail.createTransport).not.toHaveBeenCalled();
    });

    it('sends in sequence over one pooled transport, closes it, and logs each message', async () => {
      const order: string[] = [];
      mail.sendMail.mockImplementation(async (options) => {
        order.push(String(options.to));
        await new Promise((resolve) => setTimeout(resolve, 5));
        order.push(`done ${String(options.to)}`);
        return {};
      });
      const student = await addStudent(testDb.db);
      const results = await sendMany(
        [message('a@example.test', { studentId: student.id }), message('b@example.test')],
        { courseId: 'course1', kind: 'marks' },
      );
      expect(results).toEqual([{ to: 'a@example.test', ok: true }, { to: 'b@example.test', ok: true }]);
      expect(order).toEqual(['a@example.test', 'done a@example.test', 'b@example.test', 'done b@example.test']);
      expect(mail.createTransport).toHaveBeenCalledTimes(1);
      expect(mail.createTransport.mock.calls[0]?.[0]).toMatchObject({ pool: true, maxConnections: 1, host: 'smtp.example.test', port: 587, secure: false });
      expect(mail.close).toHaveBeenCalledTimes(1);

      const rows = await testDb.db.select().from(emailLog);
      expect(rows).toHaveLength(2);
      expect(rows.every((r) => r.status === 'sent' && r.error === null && r.kind === 'marks' && r.courseId === 'course1')).toBe(true);
      expect(rows.find((r) => r.toEmail === 'a@example.test')?.studentId).toBe(student.id);
    });

    it('passes the from address and attachments to nodemailer', async () => {
      configure({ SMTP_FROM: 'Portal <portal@example.test>' });
      await sendMany(
        [message('a@example.test', { attachments: [{ filename: 'backup.json.gz', content: new Uint8Array([1, 2, 3]), contentType: 'application/gzip' }] })],
        { courseId: null, kind: 'backup' },
      );
      const sent = mail.sendMail.mock.calls[0]?.[0];
      expect(sent).toMatchObject({ from: 'Portal <portal@example.test>', to: 'a@example.test', subject: 'Hello a@example.test' });
      const attachments = sent?.attachments;
      expect(Array.isArray(attachments) && attachments.length === 1).toBe(true);
    });

    it('marks 4xx replies retryable and 5xx replies final, and logs short errors', async () => {
      mail.sendMail
        .mockRejectedValueOnce(smtpError({ responseCode: 451 }))
        .mockRejectedValueOnce(smtpError({ responseCode: 550 }))
        .mockResolvedValueOnce({});
      const results = await sendMany(
        [message('a@example.test'), message('b@example.test'), message('c@example.test')],
        { courseId: null, kind: 'report' },
      );
      expect(results[0]).toMatchObject({ ok: false, retryable: true });
      expect(results[1]).toMatchObject({ ok: false, retryable: false });
      expect(results[2]).toEqual({ to: 'c@example.test', ok: true });
      expect(mail.close).toHaveBeenCalledTimes(1);
      const rows = await testDb.db.select().from(emailLog);
      expect(rows).toHaveLength(3);
      const failed = rows.filter((r) => r.status === 'failed');
      expect(failed).toHaveLength(2);
      for (const row of failed) {
        expect(row.error).toBeTruthy();
        expect((row.error ?? '').length).toBeLessThan(100);
        expect(row.error).not.toContain('secret@example.test');
      }
    });

    it('stops contacting SMTP after a connection failure and marks the rest retryable', async () => {
      mail.sendMail.mockRejectedValue(smtpError({ code: 'ECONNREFUSED' }));
      const results = await sendMany([message('a@example.test'), message('b@example.test'), message('c@example.test')], { courseId: null, kind: 'notice' });
      expect(mail.sendMail).toHaveBeenCalledTimes(1);
      expect(results.every((r) => !r.ok && r.retryable === true)).toBe(true);
      expect(await testDb.db.select().from(emailLog)).toHaveLength(3);
    });

    it('returns a failure for a message that throws a non-error value', async () => {
      mail.sendMail.mockRejectedValueOnce('weird');
      const results = await sendMany([message('a@example.test')], { courseId: null, kind: 'test' });
      expect(results[0]).toMatchObject({ ok: false, retryable: false });
    });

    it('refuses messages beyond the daily budget without contacting SMTP for them', async () => {
      configure({ EMAIL_DAILY_LIMIT: '3' });
      await testDb.db.insert(emailLog).values({ id: newId(), courseId: null, studentId: null, toEmail: 'old@example.test', kind: 'test', subject: 's', status: 'sent', error: null, createdAt: new Date() });
      expect(await emailBudget()).toEqual({ limit: 3, sent: 1, remaining: 2 });

      const results = await sendMany(
        [message('a@example.test'), message('b@example.test'), message('c@example.test'), message('d@example.test')],
        { courseId: null, kind: 'marks' },
      );
      expect(results.map((r) => r.ok)).toEqual([true, true, false, false]);
      expect(results[2]).toEqual({ to: 'c@example.test', ok: false, error: 'Daily email limit reached.', retryable: false });
      expect(mail.sendMail).toHaveBeenCalledTimes(2);
      expect(await emailBudget()).toEqual({ limit: 3, sent: 3, remaining: 0 });

      const again = await sendMany([message('e@example.test')], { courseId: null, kind: 'marks' });
      expect(again[0]).toMatchObject({ ok: false, error: 'Daily email limit reached.' });
      expect(mail.sendMail).toHaveBeenCalledTimes(2);
    });

    it('counts only sent rows from the last 24 hours', async () => {
      configure({ EMAIL_DAILY_LIMIT: '10' });
      const base = { courseId: null, studentId: null, toEmail: 'x@example.test', kind: 'test' as const, subject: 's', error: null };
      await testDb.db.insert(emailLog).values([
        { ...base, id: newId(), status: 'sent', createdAt: new Date(Date.now() - 25 * 3600 * 1000) },
        { ...base, id: newId(), status: 'failed', createdAt: new Date() },
        { ...base, id: newId(), status: 'sent', createdAt: new Date(Date.now() - 3600 * 1000) },
      ]);
      expect(await emailBudget()).toEqual({ limit: 10, sent: 1, remaining: 9 });
    });
  });

  describe('sendMail', () => {
    it('wraps one message', async () => {
      expect(await sendMail(message('a@example.test'), { courseId: null, kind: 'test' })).toEqual({ to: 'a@example.test', ok: true });
      configure({}, false);
      expect(await sendMail(message('a@example.test'), { courseId: null, kind: 'test' })).toMatchObject({ ok: false, error: 'Email is not set up.' });
    });
  });
});
