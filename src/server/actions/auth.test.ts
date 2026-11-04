import { createHash, randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashPassword, verifyPassword } from '@/lib/auth/password';
import { createSession, SESSION_COOKIE } from '@/lib/auth/session';
import { addStaff, addStudent, pointAppAtDb, restoreApp, snapshotEnv, TestCookieJar, TestNavigation } from '@/lib/auth/test-kit';
import { auditLog, authSessions, emailLog, passwordResets, rateLimits, staff, students } from '@/lib/db/schema';
import { newId } from '@/lib/ids';
import { routes } from '@/lib/routes';
import { createTestDb, type TestDb } from '@/test/db';
import {
  changePassword,
  requestPasswordReset,
  resetPassword,
  signInStaff,
  signInStudent,
  signOut,
  signOutAllDevices,
  type AuthFormState,
} from './auth';

const holder = vi.hoisted(() => ({
  jar: null as unknown,
  forwarded: null as string | null,
  afterQueue: [] as Array<() => unknown>,
  verifyDummy: vi.fn<(password: string) => void>(),
  verifyPassword: vi.fn<(password: string, stored: string | null | undefined) => void>(),
  sendMail: vi.fn<(options: Record<string, unknown>) => Promise<unknown>>(),
}));

vi.mock('next/headers', async () => {
  const kit = await import('@/lib/auth/test-kit');
  const testJar = new kit.TestCookieJar();
  holder.jar = testJar;
  return { cookies: async () => testJar, headers: async () => ({ get: (name: string) => (name === 'x-forwarded-for' ? holder.forwarded : null) }) };
});

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

vi.mock('next/server', () => ({
  after: (callback: () => unknown) => {
    holder.afterQueue.push(callback);
  },
}));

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

vi.mock('nodemailer', () => ({ createTransport: () => ({ sendMail: holder.sendMail, close: () => undefined }) }));

vi.mock('@/lib/auth/password', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/password')>();
  return {
    ...actual,
    verifyDummy: async (password: string) => {
      holder.verifyDummy(password);
      return actual.verifyDummy(password);
    },
    verifyPassword: async (password: string, stored: string | null | undefined) => {
      holder.verifyPassword(password, stored);
      return actual.verifyPassword(password, stored);
    },
  };
});

function theJar(): TestCookieJar {
  if (!(holder.jar instanceof TestCookieJar)) throw new Error('cookie jar missing');
  return holder.jar;
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

async function redirectOf(run: () => Promise<unknown>): Promise<string | AuthFormState | unknown> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof TestNavigation && error.kind === 'redirect') return `redirect ${error.target ?? ''}`;
    throw error;
  }
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const EMPTY: AuthFormState = {};
const ENV_NAMES = ['DATABASE_URL', 'TURSO_DATABASE_URL', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_PORT', 'SMTP_FROM', 'APP_URL', 'VERCEL', 'VERCEL_PROJECT_PRODUCTION_URL'];
const SMTP = { SMTP_HOST: 'smtp.example.test', SMTP_USER: 'portal@example.test', SMTP_PASS: 'fake-pass', APP_URL: 'https://portal.example.test' };

describe('auth actions', () => {
  let testDb: TestDb;
  const previous = snapshotEnv(ENV_NAMES);
  const GOOD = 'correct-horse-battery';
  let goodHash = '';

  function configure(extra: Record<string, string> = {}) {
    for (const name of ENV_NAMES.slice(2)) delete process.env[name];
    pointAppAtDb(testDb.url, extra);
  }

  async function runAfter(): Promise<void> {
    const queue = holder.afterQueue.splice(0);
    for (const callback of queue) await callback();
  }

  beforeAll(async () => {
    testDb = await createTestDb();
    goodHash = await hashPassword(GOOD);
  });
  afterAll(async () => {
    await testDb.cleanup();
  });
  beforeEach(async () => {
    theJar().clear();
    holder.forwarded = null;
    holder.afterQueue.length = 0;
    holder.verifyDummy.mockClear();
    holder.verifyPassword.mockClear();
    holder.sendMail.mockReset();
    holder.sendMail.mockResolvedValue({});
    for (const table of [authSessions, passwordResets, rateLimits, emailLog, auditLog]) await testDb.db.delete(table);
    await testDb.db.delete(staff);
    await testDb.db.delete(students);
    configure();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    restoreApp(previous);
  });

  describe('student sign in', () => {
    it('signs in with the student ID, starts a 12 hour session and goes to the portal', async () => {
      const student = await addStudent(testDb.db, { studentCode: '24500001', passwordHash: goodHash });
      const result = await redirectOf(() => signInStudent(EMPTY, form({ identifier: ' 24500001 ', password: GOOD })));
      expect(result).toBe(`redirect ${routes.me()}`);
      const rows = await testDb.db.select().from(authSessions);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ userType: 'student', userId: student.id });
      expect(theJar().options.get(SESSION_COOKIE)?.maxAge).toBeUndefined();
    });

    it('signs in with an email in any case and keeps the session when asked', async () => {
      await addStudent(testDb.db, { email: 'nadia.k@example.test', passwordHash: goodHash });
      const result = await redirectOf(() => signInStudent(EMPTY, form({ identifier: 'Nadia.K@Example.test', password: GOOD, remember: 'on' })));
      expect(result).toBe(`redirect ${routes.me()}`);
      expect(theJar().options.get(SESSION_COOKIE)?.maxAge).toBe(30 * 24 * 3600);
    });

    it('sends a student who must change the password to the password page', async () => {
      await addStudent(testDb.db, { studentCode: '24500002', passwordHash: goodHash, mustChangePassword: true });
      expect(await redirectOf(() => signInStudent(EMPTY, form({ identifier: '24500002', password: GOOD })))).toBe(`redirect ${routes.accountPassword()}`);
    });

    it('gives the same error for a wrong password, an unknown ID and an account without a password', async () => {
      await addStudent(testDb.db, { studentCode: '24500003', passwordHash: goodHash });
      await addStudent(testDb.db, { studentCode: '24500004', passwordHash: null });
      const wrong = await signInStudent(EMPTY, form({ identifier: '24500003', password: 'not-the-password' }));
      const unknown = await signInStudent(EMPTY, form({ identifier: '24599999', password: 'not-the-password' }));
      const unset = await signInStudent(EMPTY, form({ identifier: '24500004', password: 'not-the-password' }));
      expect(wrong.error).toBe('ID, email or password is incorrect.');
      expect(unknown).toEqual(wrong);
      expect(unset).toEqual(wrong);
      expect(await testDb.db.select().from(authSessions)).toHaveLength(0);
    });

    it('runs the dummy hash check for unknown accounts and accounts without a password', async () => {
      await addStudent(testDb.db, { studentCode: '24500004', passwordHash: null });
      await signInStudent(EMPTY, form({ identifier: '24599999', password: 'x-password-1' }));
      expect(holder.verifyDummy).toHaveBeenCalledTimes(1);
      await signInStudent(EMPTY, form({ identifier: '24500004', password: 'x-password-1' }));
      expect(holder.verifyDummy).toHaveBeenCalledTimes(2);
      expect(holder.verifyPassword).not.toHaveBeenCalled();
    });

    it('rejects empty fields before touching the database', async () => {
      const result = await signInStudent(EMPTY, form({ identifier: '', password: '' }));
      expect(result.error).toBeTruthy();
      expect(result.fieldErrors).toBeDefined();
      expect(await testDb.db.select().from(rateLimits)).toHaveLength(0);
    });

    it('reserves rate limit keys per account and cuts off after 10 tries without running scrypt', async () => {
      const student = await addStudent(testDb.db, { studentCode: '24500005', passwordHash: goodHash });
      for (let i = 0; i < 10; i += 1) {
        const result = await signInStudent(EMPTY, form({ identifier: '24500005', password: `wrong-${i}` }));
        expect(result.error).toBe('ID, email or password is incorrect.');
      }
      const keys = (await testDb.db.select().from(rateLimits)).map((r) => r.key).sort();
      expect(keys).toEqual([`login:acct:student:${student.id}`, `login:acct:student:${student.id}:day`]);
      holder.verifyPassword.mockClear();
      const blocked = await signInStudent(EMPTY, form({ identifier: '24500005', password: GOOD }));
      expect(blocked.error).toMatch(/^Too many attempts\. Try again in \d+ minutes?\.$/);
      expect(holder.verifyPassword).not.toHaveBeenCalled();
      expect(await testDb.db.select().from(authSessions)).toHaveLength(0);
    });

    it('limits unknown IDs by the typed value', async () => {
      for (let i = 0; i < 10; i += 1) await signInStudent(EMPTY, form({ identifier: '24588888', password: `wrong-${i}` }));
      const keys = (await testDb.db.select().from(rateLimits)).map((r) => r.key);
      expect(keys).toEqual(['login:id:24588888']);
      holder.verifyDummy.mockClear();
      const blocked = await signInStudent(EMPTY, form({ identifier: '24588888', password: 'again-wrong' }));
      expect(blocked.error).toMatch(/^Too many attempts/);
      expect(holder.verifyDummy).not.toHaveBeenCalled();
    });

    it('clears the account keys on success', async () => {
      await addStudent(testDb.db, { studentCode: '24500006', passwordHash: goodHash });
      await signInStudent(EMPTY, form({ identifier: '24500006', password: 'wrong-one' }));
      expect(await testDb.db.select().from(rateLimits)).toHaveLength(2);
      await redirectOf(() => signInStudent(EMPTY, form({ identifier: '24500006', password: GOOD })));
      expect(await testDb.db.select().from(rateLimits)).toHaveLength(0);
    });

    it('uses the forwarded IP only on Vercel and gives the IP key back after a success', async () => {
      await addStudent(testDb.db, { studentCode: '24500007', passwordHash: goodHash });
      holder.forwarded = '203.0.113.9, 10.0.0.1';
      await signInStudent(EMPTY, form({ identifier: '24500007', password: 'wrong-one' }));
      expect((await testDb.db.select().from(rateLimits)).map((r) => r.key)).not.toContain('login:ip:203.0.113.9');

      configure({ VERCEL: '1', DATABASE_URL: testDb.url });
      await signInStudent(EMPTY, form({ identifier: '24500007', password: 'wrong-two' }));
      const ip = (await testDb.db.select().from(rateLimits).where(eq(rateLimits.key, 'login:ip:203.0.113.9')))[0];
      expect(ip?.count).toBe(1);
      await redirectOf(() => signInStudent(EMPTY, form({ identifier: '24500007', password: GOOD })));
      const after = (await testDb.db.select().from(rateLimits).where(eq(rateLimits.key, 'login:ip:203.0.113.9')))[0];
      expect(after?.count).toBe(1);
    });
  });

  describe('staff sign in', () => {
    it('signs in, starts a 30 day session, audits it and goes to the dashboard', async () => {
      const member = await addStaff(testDb.db, { email: 'teacher@example.test', passwordHash: goodHash, role: 'owner' });
      const result = await redirectOf(() => signInStaff(EMPTY, form({ email: ' Teacher@Example.test ', password: GOOD })));
      expect(result).toBe(`redirect ${routes.dashboard()}`);
      expect(theJar().options.get(SESSION_COOKIE)?.maxAge).toBe(30 * 24 * 3600);
      const audits = await testDb.db.select().from(auditLog);
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({ action: 'auth.signin', actorType: 'staff', actorId: member.id });
    });

    it('sends staff who must change the password to the password page', async () => {
      await addStaff(testDb.db, { email: 'new@example.test', passwordHash: goodHash, mustChangePassword: true });
      expect(await redirectOf(() => signInStaff(EMPTY, form({ email: 'new@example.test', password: GOOD })))).toBe(`redirect ${routes.accountPassword()}`);
    });

    it('gives one generic error and audits failures without the typed email or password', async () => {
      await addStaff(testDb.db, { email: 'teacher@example.test', passwordHash: goodHash });
      await addStaff(testDb.db, { email: 'gone@example.test', passwordHash: goodHash, active: false });
      const wrong = await signInStaff(EMPTY, form({ email: 'teacher@example.test', password: 'secret-typo-1' }));
      const unknown = await signInStaff(EMPTY, form({ email: 'nobody@example.test', password: 'secret-typo-2' }));
      const inactive = await signInStaff(EMPTY, form({ email: 'gone@example.test', password: GOOD }));
      expect(wrong.error).toBe('Email or password is incorrect.');
      expect(unknown).toEqual(wrong);
      expect(inactive).toEqual(wrong);
      expect(holder.verifyDummy).toHaveBeenCalledTimes(1);
      const audits = await testDb.db.select().from(auditLog);
      expect(audits).toHaveLength(3);
      expect(audits.every((a) => a.action === 'auth.signin_failed')).toBe(true);
      const dump = JSON.stringify(audits);
      expect(dump).not.toContain('secret-typo');
      expect(dump).not.toContain('nobody@example.test');
      expect(await testDb.db.select().from(authSessions)).toHaveLength(0);
    });

    it('cuts off after 10 tries per account', async () => {
      const member = await addStaff(testDb.db, { email: 'teacher@example.test', passwordHash: goodHash });
      for (let i = 0; i < 10; i += 1) await signInStaff(EMPTY, form({ email: 'teacher@example.test', password: `wrong-${i}` }));
      const keys = (await testDb.db.select().from(rateLimits)).map((r) => r.key);
      expect(keys).toContain(`login:acct:staff:${member.id}`);
      holder.verifyPassword.mockClear();
      const blocked = await signInStaff(EMPTY, form({ email: 'teacher@example.test', password: GOOD }));
      expect(blocked.error).toMatch(/^Too many attempts\. Try again in \d+ minutes?\.$/);
      expect(holder.verifyPassword).not.toHaveBeenCalled();
    });
  });

  describe('sign out', () => {
    it('deletes the session and cookie and goes to the right sign in page', async () => {
      const member = await addStaff(testDb.db, { passwordHash: goodHash });
      await createSession('staff', member.id, { persistent: true });
      expect(await redirectOf(() => signOut(new FormData()))).toBe(`redirect ${routes.staffLogin()}`);
      expect(theJar().get(SESSION_COOKIE)).toBeUndefined();
      expect(await testDb.db.select().from(authSessions)).toHaveLength(0);

      const student = await addStudent(testDb.db);
      await createSession('student', student.id, { persistent: false });
      expect(await redirectOf(() => signOut(new FormData()))).toBe(`redirect ${routes.home()}`);
    });

    it('goes home when nobody is signed in', async () => {
      expect(await redirectOf(() => signOut(new FormData()))).toBe(`redirect ${routes.home()}`);
    });

    it('signs out of all devices', async () => {
      const member = await addStaff(testDb.db, { passwordHash: goodHash });
      await createSession('staff', member.id, { persistent: true });
      theJar().clear();
      await createSession('staff', member.id, { persistent: true });
      const other = await addStaff(testDb.db);
      theJar().clear();
      await createSession('staff', other.id, { persistent: true });
      theJar().clear();
      await createSession('staff', member.id, { persistent: true });
      expect(await redirectOf(() => signOutAllDevices(new FormData()))).toBe(`redirect ${routes.staffLogin()}`);
      const rows = await testDb.db.select().from(authSessions);
      expect(rows.map((r) => r.userId)).toEqual([other.id]);
      expect(theJar().get(SESSION_COOKIE)).toBeUndefined();
    });
  });

  describe('requestPasswordReset', () => {
    it('explains that email is missing instead of pretending', async () => {
      const result = await requestPasswordReset(EMPTY, form({ email: 'a@example.test', userType: 'student' }));
      expect(result.error).toMatch(/not set up/);
      expect(holder.afterQueue).toHaveLength(0);
    });

    it('rejects a bad address', async () => {
      configure(SMTP);
      const result = await requestPasswordReset(EMPTY, form({ email: 'not-an-email', userType: 'student' }));
      expect(result.error).toBeTruthy();
      expect(result.done).toBeUndefined();
    });

    it('gives the same answer whether or not the account exists, and sends only inside after()', async () => {
      configure(SMTP);
      const student = await addStudent(testDb.db, { email: 'real@example.test', name: 'Real Person' });
      const known = await requestPasswordReset(EMPTY, form({ email: 'Real@Example.test', userType: 'student' }));
      const unknown = await requestPasswordReset(EMPTY, form({ email: 'ghost@example.test', userType: 'student' }));
      expect(known).toEqual({ done: true, message: 'If that email has an account, a reset link is on its way.' });
      expect(unknown).toEqual(known);
      expect(holder.sendMail).not.toHaveBeenCalled();
      expect(await testDb.db.select().from(passwordResets)).toHaveLength(0);

      await runAfter();
      expect(holder.sendMail).toHaveBeenCalledTimes(1);
      const mail = holder.sendMail.mock.calls[0]?.[0];
      expect(mail?.to).toBe('real@example.test');
      const match = /https:\/\/portal\.example\.test\/reset\?token=([A-Za-z0-9_-]+)/.exec(String(mail?.text));
      expect(match).not.toBeNull();
      const token = match?.[1] ?? '';
      const rows = await testDb.db.select().from(passwordResets);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ userType: 'student', userId: student.id, usedAt: null, tokenHash: sha256(token) });
      expect(rows[0]?.tokenHash).not.toBe(token);
      const ttl = (rows[0]?.expiresAt.getTime() ?? 0) - (rows[0]?.createdAt.getTime() ?? 0);
      expect(ttl).toBe(30 * 60 * 1000);
      const logs = await testDb.db.select().from(emailLog);
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({ kind: 'reset', status: 'sent' });
    });

    it('builds staff links for staff, only from APP_URL, and ignores inactive staff', async () => {
      configure(SMTP);
      await addStaff(testDb.db, { email: 'boss@example.test' });
      await addStaff(testDb.db, { email: 'off@example.test', active: false });
      await requestPasswordReset(EMPTY, form({ email: 'boss@example.test', userType: 'staff' }));
      await requestPasswordReset(EMPTY, form({ email: 'off@example.test', userType: 'staff' }));
      await runAfter();
      expect(holder.sendMail).toHaveBeenCalledTimes(1);
      expect(String(holder.sendMail.mock.calls[0]?.[0]?.text)).toContain('https://portal.example.test/staff/reset?token=');
    });

    it('does not mix up account types', async () => {
      configure(SMTP);
      await addStudent(testDb.db, { email: 'only-student@example.test' });
      await requestPasswordReset(EMPTY, form({ email: 'only-student@example.test', userType: 'staff' }));
      await runAfter();
      expect(holder.sendMail).not.toHaveBeenCalled();
    });

    it('replaces the unused token of that user on a new request', async () => {
      configure(SMTP);
      await addStudent(testDb.db, { email: 'real@example.test' });
      await requestPasswordReset(EMPTY, form({ email: 'real@example.test', userType: 'student' }));
      await runAfter();
      const first = (await testDb.db.select().from(passwordResets))[0]?.tokenHash;
      await requestPasswordReset(EMPTY, form({ email: 'real@example.test', userType: 'student' }));
      await runAfter();
      const rows = await testDb.db.select().from(passwordResets);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.tokenHash).not.toBe(first);
    });

    it('allows 3 requests per hour per email and answers the same after that, without sending', async () => {
      configure(SMTP);
      await addStudent(testDb.db, { email: 'real@example.test' });
      const answers: AuthFormState[] = [];
      for (let i = 0; i < 4; i += 1) {
        answers.push(await requestPasswordReset(EMPTY, form({ email: 'real@example.test', userType: 'student' })));
      }
      expect(new Set(answers.map((a) => JSON.stringify(a))).size).toBe(1);
      expect(holder.afterQueue).toHaveLength(3);
      await runAfter();
      expect(holder.sendMail).toHaveBeenCalledTimes(3);
    });

    it('stops at 50 reset emails a day for the whole deployment', async () => {
      configure(SMTP);
      await addStudent(testDb.db, { email: 'real@example.test' });
      await testDb.db.insert(rateLimits).values({ key: 'reset:global', count: 50, windowStart: Date.now() });
      await requestPasswordReset(EMPTY, form({ email: 'real@example.test', userType: 'student' }));
      await runAfter();
      expect(holder.sendMail).not.toHaveBeenCalled();
    });
  });

  describe('resetPassword', () => {
    async function makeReset(userType: 'staff' | 'student', userId: string, overrides: { expiresAt?: Date; usedAt?: Date | null } = {}) {
      const token = randomBytes(32).toString('base64url');
      await testDb.db.insert(passwordResets).values({
        id: newId(),
        userType,
        userId,
        tokenHash: sha256(token),
        expiresAt: overrides.expiresAt ?? new Date(Date.now() + 20 * 60 * 1000),
        usedAt: overrides.usedAt ?? null,
        createdAt: new Date(),
      });
      return token;
    }

    const NEW_PASSWORD = 'a-fresh-password-9';

    it('sets the password, ends every old session, clears the login keys and signs in with a fresh session', async () => {
      const student = await addStudent(testDb.db, { studentCode: '24500010', passwordHash: goodHash, mustChangePassword: true });
      await createSession('student', student.id, { persistent: true });
      theJar().clear();
      await createSession('student', student.id, { persistent: true });
      theJar().clear();
      await testDb.db.insert(rateLimits).values([
        { key: `login:acct:student:${student.id}`, count: 9, windowStart: Date.now() },
        { key: `login:acct:student:${student.id}:day`, count: 9, windowStart: Date.now() },
        { key: 'login:acct:student:other', count: 3, windowStart: Date.now() },
      ]);
      const token = await makeReset('student', student.id);

      const result = await redirectOf(() => resetPassword(EMPTY, form({ token, userType: 'student', password: NEW_PASSWORD, confirm: NEW_PASSWORD })));
      expect(result).toBe(`redirect ${routes.me()}`);

      const row = (await testDb.db.select().from(students).where(eq(students.id, student.id)))[0];
      expect(await verifyPassword(NEW_PASSWORD, row?.passwordHash)).toBe(true);
      expect(row?.mustChangePassword).toBe(false);
      expect(row?.passwordSetAt).toBeInstanceOf(Date);
      const sessions = await testDb.db.select().from(authSessions);
      expect(sessions).toHaveLength(1);
      expect(theJar().get(SESSION_COOKIE)).toBeDefined();
      expect((await testDb.db.select().from(rateLimits)).map((r) => r.key)).toEqual(['login:acct:student:other']);
      expect((await testDb.db.select().from(passwordResets))[0]?.usedAt).toBeInstanceOf(Date);
      const audits = await testDb.db.select().from(auditLog);
      expect(audits.map((a) => a.action)).toContain('password.reset');
      expect(JSON.stringify(audits)).not.toContain(NEW_PASSWORD);
    });

    it('resets a staff password and goes to the dashboard', async () => {
      const member = await addStaff(testDb.db, { passwordHash: goodHash, mustChangePassword: true });
      const token = await makeReset('staff', member.id);
      const result = await redirectOf(() => resetPassword(EMPTY, form({ token, userType: 'staff', password: 'long enough new password', confirm: 'long enough new password' })));
      expect(result).toBe(`redirect ${routes.dashboard()}`);
      const row = (await testDb.db.select().from(staff).where(eq(staff.id, member.id)))[0];
      expect(row?.mustChangePassword).toBe(false);
      expect(await verifyPassword('long enough new password', row?.passwordHash)).toBe(true);
    });

    it('works once only', async () => {
      const student = await addStudent(testDb.db, { passwordHash: goodHash });
      const token = await makeReset('student', student.id);
      await redirectOf(() => resetPassword(EMPTY, form({ token, userType: 'student', password: NEW_PASSWORD, confirm: NEW_PASSWORD })));
      theJar().clear();
      const again = await resetPassword(EMPTY, form({ token, userType: 'student', password: 'another-new-pass-7', confirm: 'another-new-pass-7' }));
      expect(again.error).toMatch(/invalid or has expired/);
      const row = (await testDb.db.select().from(students).where(eq(students.id, student.id)))[0];
      expect(await verifyPassword(NEW_PASSWORD, row?.passwordHash)).toBe(true);
    });

    it('refuses expired, used, unknown and wrong-type tokens without changing anything', async () => {
      const student = await addStudent(testDb.db, { passwordHash: goodHash });
      const expired = await makeReset('student', student.id, { expiresAt: new Date(Date.now() - 1000) });
      const used = await makeReset('student', student.id, { usedAt: new Date() });
      const fresh = await makeReset('student', student.id);
      const unknown = randomBytes(32).toString('base64url');
      for (const [token, userType] of [[expired, 'student'], [used, 'student'], [unknown, 'student'], [fresh, 'staff']] as const) {
        const result = await resetPassword(EMPTY, form({ token, userType, password: NEW_PASSWORD, confirm: NEW_PASSWORD }));
        expect(result.error).toMatch(/invalid or has expired/);
      }
      const row = (await testDb.db.select().from(students).where(eq(students.id, student.id)))[0];
      expect(row?.passwordHash).toBe(goodHash);
      expect(await testDb.db.select().from(authSessions)).toHaveLength(0);
    });

    it('checks the rules before using up the link', async () => {
      const student = await addStudent(testDb.db, { studentCode: '24500011', passwordHash: goodHash });
      const token = await makeReset('student', student.id);
      const weak = await resetPassword(EMPTY, form({ token, userType: 'student', password: 'short', confirm: 'short' }));
      expect(weak.fieldErrors?.password).toBeTruthy();
      const withCode = await resetPassword(EMPTY, form({ token, userType: 'student', password: 'my-24500011-pass', confirm: 'my-24500011-pass' }));
      expect(withCode.fieldErrors?.password).toMatch(/student ID/);
      const mismatch = await resetPassword(EMPTY, form({ token, userType: 'student', password: NEW_PASSWORD, confirm: 'different-one-1' }));
      expect(mismatch.fieldErrors?.confirm).toBeTruthy();
      expect((await testDb.db.select().from(passwordResets))[0]?.usedAt).toBeNull();
      const ok = await redirectOf(() => resetPassword(EMPTY, form({ token, userType: 'student', password: NEW_PASSWORD, confirm: NEW_PASSWORD })));
      expect(ok).toBe(`redirect ${routes.me()}`);
    });

    it('rejects a malformed token field', async () => {
      const result = await resetPassword(EMPTY, form({ token: 'short', userType: 'student', password: NEW_PASSWORD, confirm: NEW_PASSWORD }));
      expect(result.error).toMatch(/invalid or has expired/);
    });

    it('refuses to reset an inactive staff account', async () => {
      const member = await addStaff(testDb.db, { passwordHash: goodHash, active: false });
      const token = await makeReset('staff', member.id);
      const result = await resetPassword(EMPTY, form({ token, userType: 'staff', password: 'long enough new password', confirm: 'long enough new password' }));
      expect(result.error).toMatch(/invalid or has expired/);
    });
  });

  describe('changePassword', () => {
    const NEW_PASSWORD = 'a-brand-new-password-3';

    async function signedInStudent(overrides: Parameters<typeof addStudent>[1] = {}) {
      const student = await addStudent(testDb.db, { studentCode: '24500020', passwordHash: goodHash, ...overrides });
      await createSession('student', student.id, { persistent: true });
      return student;
    }

    it('needs a signed-in user', async () => {
      expect(await changePassword({ currentPassword: GOOD, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD })).toEqual({ ok: false, error: 'Please sign in again.' });
    });

    it('changes the password, keeps only the current session and returns where to go', async () => {
      const student = await signedInStudent();
      const keep = theJar().get(SESSION_COOKIE)?.value ?? '';
      const now = new Date();
      await testDb.db.insert(authSessions).values({ id: newId(), userType: 'student', userId: student.id, expiresAt: new Date(Date.now() + 3600_000), createdAt: now, lastSeenAt: now });
      const result = await changePassword({ currentPassword: GOOD, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD });
      expect(result).toEqual({ ok: true, data: { redirectTo: routes.me() } });
      const row = (await testDb.db.select().from(students).where(eq(students.id, student.id)))[0];
      expect(await verifyPassword(NEW_PASSWORD, row?.passwordHash)).toBe(true);
      const sessions = await testDb.db.select().from(authSessions);
      expect(sessions).toHaveLength(1);
      expect(sessions[0]?.id).toBe(sha256(keep));
    });

    it('works while the password change is forced, and then clears the flag', async () => {
      const member = await addStaff(testDb.db, { passwordHash: goodHash, mustChangePassword: true });
      await createSession('staff', member.id, { persistent: true });
      const result = await changePassword({ currentPassword: GOOD, newPassword: 'a staff password that is long', confirmPassword: 'a staff password that is long' });
      expect(result).toEqual({ ok: true, data: { redirectTo: routes.dashboard() } });
      expect((await testDb.db.select().from(staff).where(eq(staff.id, member.id)))[0]?.mustChangePassword).toBe(false);
    });

    it('refuses a wrong current password with a field error and changes nothing', async () => {
      const student = await signedInStudent();
      const result = await changePassword({ currentPassword: 'wrong-current-1', newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD });
      expect(result).toMatchObject({ ok: false, fieldErrors: { currentPassword: expect.any(String) } });
      expect((await testDb.db.select().from(students).where(eq(students.id, student.id)))[0]?.passwordHash).toBe(goodHash);
    });

    it('rate limits the current password check', async () => {
      await signedInStudent();
      for (let i = 0; i < 10; i += 1) await changePassword({ currentPassword: `wrong-${i}-pw`, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD });
      holder.verifyPassword.mockClear();
      const blocked = await changePassword({ currentPassword: GOOD, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD });
      expect(blocked).toMatchObject({ ok: false });
      expect(blocked.ok ? '' : blocked.error).toMatch(/^Too many attempts/);
      expect(holder.verifyPassword).not.toHaveBeenCalled();
    });

    it('applies the password rules and checks the confirmation', async () => {
      await signedInStudent();
      expect(await changePassword({ currentPassword: GOOD, newPassword: 'short', confirmPassword: 'short' })).toMatchObject({ ok: false, fieldErrors: { newPassword: expect.any(String) } });
      expect(await changePassword({ currentPassword: GOOD, newPassword: 'has-24500020-inside', confirmPassword: 'has-24500020-inside' })).toMatchObject({ ok: false, fieldErrors: { newPassword: expect.stringMatching(/student ID/) } });
      expect(await changePassword({ currentPassword: GOOD, newPassword: NEW_PASSWORD, confirmPassword: 'not-the-same-1' })).toMatchObject({ ok: false, fieldErrors: { confirmPassword: expect.any(String) } });
      expect(await changePassword({ currentPassword: GOOD, newPassword: GOOD, confirmPassword: GOOD })).toMatchObject({ ok: false, fieldErrors: { newPassword: expect.any(String) } });
      expect(await changePassword('nonsense')).toMatchObject({ ok: false });
    });
  });
});
