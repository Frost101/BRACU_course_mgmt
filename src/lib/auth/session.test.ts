import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { authSessions, staff, students } from '@/lib/db/schema';
import { createTestDb, type TestDb } from '@/test/db';
import {
  createSession,
  destroyAllSessions,
  destroyOtherSessions,
  destroySession,
  generateSessionToken,
  getCurrentUser,
  hashSessionToken,
  sessionLifetime,
  SESSION_COOKIE,
  shouldTouchSession,
} from './session';
import { addStaff, addStudent, pointAppAtDb, restoreApp, snapshotEnv, TestCookieJar } from './test-kit';

const jar = vi.hoisted(() => ({ current: null as null | { get: (n: string) => unknown; set: (...a: never[]) => void; delete: (n: string) => void } }));

vi.mock('next/headers', async () => {
  const kit = await import('./test-kit');
  const testJar = new kit.TestCookieJar();
  jar.current = testJar;
  return { cookies: async () => testJar, headers: async () => new Headers() };
});

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function theJar(): TestCookieJar {
  if (!(jar.current instanceof TestCookieJar)) throw new Error('cookie jar missing');
  return jar.current;
}

describe('session helpers', () => {
  it('makes 43 character base64url tokens and hashes them to sha256 hex', () => {
    const token = generateSessionToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateSessionToken()).not.toBe(token);
    const hash = hashSessionToken(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashSessionToken(token)).toBe(hash);
    expect(hash).not.toContain(token);
  });

  it('sets lifetimes by role and keep-me-signed-in', () => {
    expect(sessionLifetime('staff', false)).toEqual({ ttlMs: 30 * DAY, maxAgeSeconds: 30 * 24 * 3600 });
    expect(sessionLifetime('staff', true)).toEqual({ ttlMs: 30 * DAY, maxAgeSeconds: 30 * 24 * 3600 });
    expect(sessionLifetime('student', false)).toEqual({ ttlMs: 12 * HOUR, maxAgeSeconds: null });
    expect(sessionLifetime('student', true)).toEqual({ ttlMs: 30 * DAY, maxAgeSeconds: 30 * 24 * 3600 });
  });

  it('touches last seen at most once per hour', () => {
    const now = new Date('2026-09-01T12:00:00Z');
    expect(shouldTouchSession(new Date(now.getTime() - 59 * 60 * 1000), now)).toBe(false);
    expect(shouldTouchSession(new Date(now.getTime() - HOUR), now)).toBe(true);
    expect(shouldTouchSession(new Date(now.getTime() - 5 * HOUR), now)).toBe(true);
  });
});

describe('session flow', () => {
  let testDb: TestDb;
  const previous = snapshotEnv(['DATABASE_URL', 'TURSO_DATABASE_URL', 'VERCEL', 'VERCEL_ENV', 'NODE_ENV']);

  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => {
    await testDb.cleanup();
  });
  beforeEach(async () => {
    theJar().clear();
    await testDb.db.delete(authSessions);
    pointAppAtDb(testDb.url);
  });
  afterEach(() => {
    restoreApp(previous);
  });

  it('creates a staff session with a 30 day cookie and stores only the hash', async () => {
    const member = await addStaff(testDb.db);
    await createSession('staff', member.id, { persistent: false });

    const token = theJar().get(SESSION_COOKIE)?.value;
    expect(token).toBeTruthy();
    const options = theJar().options.get(SESSION_COOKIE);
    expect(options).toMatchObject({ httpOnly: true, sameSite: 'lax', path: '/', maxAge: 30 * 24 * 3600, secure: false });

    const rows = await testDb.db.select().from(authSessions);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(hashSessionToken(token ?? ''));
    expect(rows[0]?.id).not.toBe(token);
    expect(rows[0]?.userType).toBe('staff');
    const ttl = (rows[0]?.expiresAt.getTime() ?? 0) - (rows[0]?.createdAt.getTime() ?? 0);
    expect(ttl).toBe(30 * DAY);

    const after = (await testDb.db.select().from(staff).where(eq(staff.id, member.id)))[0];
    expect(after?.lastLoginAt).toBeInstanceOf(Date);
  });

  it('gives students a session cookie for 12 hours, or 30 days when kept', async () => {
    const student = await addStudent(testDb.db);
    await createSession('student', student.id, { persistent: false });
    expect(theJar().options.get(SESSION_COOKIE)?.maxAge).toBeUndefined();
    const short = (await testDb.db.select().from(authSessions))[0];
    expect((short?.expiresAt.getTime() ?? 0) - (short?.createdAt.getTime() ?? 0)).toBe(12 * HOUR);

    await createSession('student', student.id, { persistent: true });
    expect(theJar().options.get(SESSION_COOKIE)?.maxAge).toBe(30 * 24 * 3600);
    const rows = await testDb.db.select().from(authSessions);
    expect(rows).toHaveLength(1);
    expect((rows[0]?.expiresAt.getTime() ?? 0) - (rows[0]?.createdAt.getTime() ?? 0)).toBe(30 * DAY);
    const after = (await testDb.db.select().from(students).where(eq(students.id, student.id)))[0];
    expect(after?.lastLoginAt).toBeInstanceOf(Date);
  });

  it('marks the cookie secure in production', async () => {
    pointAppAtDb(testDb.url, { NODE_ENV: 'production' });
    const member = await addStaff(testDb.db);
    await createSession('staff', member.id, { persistent: true });
    expect(theJar().options.get(SESSION_COOKIE)?.secure).toBe(true);
  });

  it('deletes the row of an existing cookie when a new session starts', async () => {
    const member = await addStaff(testDb.db);
    await createSession('staff', member.id, { persistent: true });
    const first = theJar().get(SESSION_COOKIE)?.value;
    await createSession('staff', member.id, { persistent: true });
    const second = theJar().get(SESSION_COOKIE)?.value;
    expect(second).not.toBe(first);
    const rows = await testDb.db.select().from(authSessions);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(hashSessionToken(second ?? ''));
  });

  it('returns the safe user without a password hash', async () => {
    const member = await addStaff(testDb.db, { role: 'owner', email: 'boss@example.test' });
    await createSession('staff', member.id, { persistent: true });
    const user = await getCurrentUser();
    expect(user?.type).toBe('staff');
    if (user?.type !== 'staff') throw new Error('expected staff');
    expect(user.staff.email).toBe('boss@example.test');
    expect('passwordHash' in user.staff).toBe(false);
    expect(JSON.stringify(user)).not.toContain('not-a-real-hash');
    expect(user.sessionId).toMatch(/^[0-9a-f]{64}$/);

    const student = await addStudent(testDb.db, { passwordHash: 'secret-student-hash' });
    await createSession('student', student.id, { persistent: false });
    const studentUser = await getCurrentUser();
    expect(studentUser?.type).toBe('student');
    expect(JSON.stringify(studentUser)).not.toContain('secret-student-hash');
  });

  it('returns null without a cookie or with an unknown token', async () => {
    expect(await getCurrentUser()).toBeNull();
    theJar().set(SESSION_COOKIE, 'unknown-token');
    expect(await getCurrentUser()).toBeNull();
  });

  it('returns null and deletes an expired session', async () => {
    const member = await addStaff(testDb.db);
    await createSession('staff', member.id, { persistent: true });
    await testDb.db.update(authSessions).set({ expiresAt: new Date(Date.now() - 1000) });
    expect(await getCurrentUser()).toBeNull();
    expect(await testDb.db.select().from(authSessions)).toHaveLength(0);
  });

  it('returns null and deletes the session of an inactive staff member', async () => {
    const member = await addStaff(testDb.db);
    await createSession('staff', member.id, { persistent: true });
    await testDb.db.update(staff).set({ active: false }).where(eq(staff.id, member.id));
    expect(await getCurrentUser()).toBeNull();
    expect(await testDb.db.select().from(authSessions)).toHaveLength(0);
  });

  it('returns null and deletes the session when the user is gone', async () => {
    const student = await addStudent(testDb.db);
    await createSession('student', student.id, { persistent: false });
    await testDb.db.delete(students).where(eq(students.id, student.id));
    expect(await getCurrentUser()).toBeNull();
    expect(await testDb.db.select().from(authSessions)).toHaveLength(0);
  });

  it('updates last seen at most once per hour and never sets cookies', async () => {
    const member = await addStaff(testDb.db);
    await createSession('staff', member.id, { persistent: true });
    const token = theJar().get(SESSION_COOKIE)?.value ?? '';
    const id = hashSessionToken(token);

    const recent = new Date(Date.now() - 10 * 60 * 1000);
    await testDb.db.update(authSessions).set({ lastSeenAt: recent }).where(eq(authSessions.id, id));
    const setSpy = vi.spyOn(theJar(), 'set');
    await getCurrentUser();
    expect((await testDb.db.select().from(authSessions))[0]?.lastSeenAt.getTime()).toBe(recent.getTime());

    const old = new Date(Date.now() - 2 * HOUR);
    await testDb.db.update(authSessions).set({ lastSeenAt: old }).where(eq(authSessions.id, id));
    await getCurrentUser();
    expect((await testDb.db.select().from(authSessions))[0]?.lastSeenAt.getTime()).toBeGreaterThan(old.getTime() + HOUR);
    expect(setSpy).not.toHaveBeenCalled();
    setSpy.mockRestore();
  });

  it('destroySession removes the row and the cookie', async () => {
    const member = await addStaff(testDb.db);
    await createSession('staff', member.id, { persistent: true });
    await destroySession();
    expect(theJar().get(SESSION_COOKIE)).toBeUndefined();
    expect(await testDb.db.select().from(authSessions)).toHaveLength(0);
    await expect(destroySession()).resolves.toBeUndefined();
  });

  it('destroyAllSessions removes every session of one user only', async () => {
    const a = await addStaff(testDb.db);
    const b = await addStaff(testDb.db);
    await createSession('staff', a.id, { persistent: true });
    theJar().clear();
    await createSession('staff', a.id, { persistent: true });
    theJar().clear();
    await createSession('staff', b.id, { persistent: true });
    expect(await testDb.db.select().from(authSessions)).toHaveLength(3);
    await destroyAllSessions('staff', a.id);
    const rows = await testDb.db.select().from(authSessions);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.userId).toBe(b.id);
  });

  it('destroyOtherSessions keeps the current session', async () => {
    const a = await addStaff(testDb.db);
    const b = await addStaff(testDb.db);
    await createSession('staff', a.id, { persistent: true });
    theJar().clear();
    await createSession('staff', b.id, { persistent: true });
    theJar().clear();
    await createSession('staff', a.id, { persistent: true });
    const current = hashSessionToken(theJar().get(SESSION_COOKIE)?.value ?? '');
    await destroyOtherSessions();
    const rows = await testDb.db.select().from(authSessions);
    expect(rows.map((r) => r.id).sort()).toEqual([current, ...rows.filter((r) => r.userId === b.id).map((r) => r.id)].sort());
    expect(rows.filter((r) => r.userId === a.id)).toHaveLength(1);
    expect(rows.filter((r) => r.userId === b.id)).toHaveLength(1);
  });
});
