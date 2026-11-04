import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { authSessions, staff } from '@/lib/db/schema';
import { routes } from '@/lib/routes';
import { createTestDb, type TestDb } from '@/test/db';
import {
  checkCourseAccess,
  checkOwner,
  checkStaff,
  checkStudent,
  getCapabilities,
  listAccessibleCourses,
  requireCourseAccess,
  requireOwner,
  requireSignedIn,
  requireStaff,
  requireStudent,
  resolveCourseAccess,
} from './guards';
import { createSession } from './session';
import { addCourse, addStaff, addStudent, assign, pointAppAtDb, restoreApp, snapshotEnv, TestCookieJar, TestNavigation } from './test-kit';
import type { SafeStaff } from './types';

const holder = vi.hoisted(() => ({ jar: null as unknown }));

vi.mock('next/headers', async () => {
  const kit = await import('./test-kit');
  const testJar = new kit.TestCookieJar();
  holder.jar = testJar;
  return { cookies: async () => testJar, headers: async () => new Headers() };
});

vi.mock('next/navigation', async () => {
  const kit = await import('./test-kit');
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

function theJar(): TestCookieJar {
  if (!(holder.jar instanceof TestCookieJar)) throw new Error('cookie jar missing');
  return holder.jar;
}

async function outcome(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
    return 'allowed';
  } catch (error) {
    if (error instanceof TestNavigation) return error.kind === 'redirect' ? `redirect ${error.target}` : 'not-found';
    throw error;
  }
}

function safe(row: Awaited<ReturnType<typeof addStaff>>): SafeStaff {
  const { passwordHash: _hash, ...rest } = row;
  void _hash;
  return rest;
}

describe('guards', () => {
  let testDb: TestDb;
  const previous = snapshotEnv(['DATABASE_URL', 'TURSO_DATABASE_URL']);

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

  async function signInStaff(overrides: Partial<Parameters<typeof addStaff>[1]> = {}) {
    const member = await addStaff(testDb.db, overrides);
    await createSession('staff', member.id, { persistent: true });
    return member;
  }

  describe('signed out', () => {
    it('sends staff pages to the staff sign in and student pages to the home page', async () => {
      expect(await outcome(() => requireStaff())).toBe(`redirect ${routes.staffLogin()}`);
      expect(await outcome(() => requireOwner())).toBe(`redirect ${routes.staffLogin()}`);
      expect(await outcome(() => requireCourseAccess('abc', 'view'))).toBe(`redirect ${routes.staffLogin()}`);
      expect(await outcome(() => requireStudent())).toBe(`redirect ${routes.home()}`);
      expect(await outcome(() => requireSignedIn())).toBe(`redirect ${routes.home()}`);
    });

    it('returns null from every check', async () => {
      expect(await checkStaff()).toBeNull();
      expect(await checkOwner()).toBeNull();
      expect(await checkStudent()).toBeNull();
      expect(await checkCourseAccess('abc', 'view')).toBeNull();
      expect(await resolveCourseAccess('abc', 'view')).toEqual({ ok: false, reason: 'signed-out' });
    });
  });

  describe('roles', () => {
    it('lets an owner through every staff guard, without a password hash', async () => {
      await signInStaff({ role: 'owner' });
      const owner = await requireOwner();
      expect(owner.role).toBe('owner');
      expect('passwordHash' in owner).toBe(false);
      expect((await requireStaff()).id).toBe(owner.id);
      expect((await checkOwner())?.id).toBe(owner.id);
    });

    it('refuses an assistant on owner guards', async () => {
      await signInStaff({ role: 'assistant' });
      expect(await requireStaff()).toBeTruthy();
      expect(await outcome(() => requireOwner())).toBe('not-found');
      expect(await checkOwner()).toBeNull();
      expect((await checkStaff())?.role).toBe('assistant');
    });

    it('keeps students out of staff guards and staff out of student guards', async () => {
      const student = await addStudent(testDb.db);
      await createSession('student', student.id, { persistent: false });
      expect(await outcome(() => requireStaff())).toBe(`redirect ${routes.staffLogin()}`);
      expect(await checkStaff()).toBeNull();
      expect((await requireStudent()).id).toBe(student.id);
      expect((await checkStudent())?.id).toBe(student.id);
      expect(await outcome(() => requireSignedIn())).toBe('allowed');

      theJar().clear();
      await signInStaff();
      expect(await outcome(() => requireStudent())).toBe(`redirect ${routes.home()}`);
      expect(await checkStudent()).toBeNull();
    });

    it('sends a student with a forced password change to the password page', async () => {
      const student = await addStudent(testDb.db, { mustChangePassword: true });
      await createSession('student', student.id, { persistent: false });
      expect(await outcome(() => requireStudent())).toBe(`redirect ${routes.accountPassword()}`);
      expect(await checkStudent()).toBeNull();
    });
  });

  describe('must change password', () => {
    it('redirects pages and refuses checks while the flag is set', async () => {
      const owner = await signInStaff({ role: 'owner', mustChangePassword: true });
      const course = await addCourse(testDb.db);
      expect(await outcome(() => requireStaff())).toBe(`redirect ${routes.accountPassword()}`);
      expect(await outcome(() => requireOwner())).toBe(`redirect ${routes.accountPassword()}`);
      expect(await outcome(() => requireCourseAccess(course.id, 'view'))).toBe(`redirect ${routes.accountPassword()}`);
      expect(await checkStaff()).toBeNull();
      expect(await checkOwner()).toBeNull();
      expect(await checkCourseAccess(course.id, 'view')).toBeNull();
      expect(await resolveCourseAccess(course.id, 'view')).toEqual({ ok: false, reason: 'must-change-password' });
      // requireSignedIn does not enforce it, so the password page itself can load.
      expect(await outcome(() => requireSignedIn())).toBe('allowed');
      await testDb.db.update(staff).set({ mustChangePassword: false }).where(eq(staff.id, owner.id));
      theJar().clear();
      await createSession('staff', owner.id, { persistent: true });
      expect((await requireStaff()).id).toBe(owner.id);
    });
  });

  describe('inactive staff', () => {
    it('never passes, because the session is gone', async () => {
      const member = await signInStaff({ role: 'owner' });
      await testDb.db.update(staff).set({ active: false }).where(eq(staff.id, member.id));
      expect(await outcome(() => requireStaff())).toBe(`redirect ${routes.staffLogin()}`);
      expect(await checkStaff()).toBeNull();
    });

    it('has no capabilities even when asked directly', async () => {
      const course = await addCourse(testDb.db);
      const member = await addStaff(testDb.db, { active: false });
      await assign(testDb.db, course.id, member.id, { attendance: true, marks: true });
      expect(await getCapabilities(safe(member), course.id)).toEqual([]);
      expect(await listAccessibleCourses(safe(member))).toEqual([]);
    });
  });

  describe('course access', () => {
    it('gives owners all four capabilities and nothing for a missing course', async () => {
      const owner = await signInStaff({ role: 'owner' });
      const course = await addCourse(testDb.db);
      const access = await requireCourseAccess(course.id, 'manage');
      expect(access.caps).toEqual(['view', 'attendance', 'marks', 'manage']);
      expect(access.readOnly).toBe(false);
      expect(access.course.id).toBe(course.id);
      expect(access.settings.attendance.presentKey).toBe('P');
      expect('passwordHash' in access.staff).toBe(false);
      expect(await outcome(() => requireCourseAccess('missing-course', 'view'))).toBe('not-found');
      expect(await checkCourseAccess('missing-course', 'view')).toBeNull();
      expect(await getCapabilities(safe(owner), 'missing-course')).toEqual([]);
    });

    it('gives assistants view plus their flags, only on assigned courses', async () => {
      const member = await signInStaff({ role: 'assistant' });
      const course = await addCourse(testDb.db);
      const other = await addCourse(testDb.db, { section: '2' });
      expect(await outcome(() => requireCourseAccess(course.id, 'view'))).toBe('not-found');

      await assign(testDb.db, course.id, member.id, {});
      expect((await requireCourseAccess(course.id, 'view')).caps).toEqual(['view']);
      expect(await outcome(() => requireCourseAccess(course.id, 'attendance'))).toBe('not-found');
      expect(await outcome(() => requireCourseAccess(course.id, 'marks'))).toBe('not-found');
      expect(await outcome(() => requireCourseAccess(other.id, 'view'))).toBe('not-found');
    });
  });

  describe('assistant flags', () => {
    it('grants attendance only with the attendance flag', async () => {
      const member = await signInStaff({ role: 'assistant' });
      const course = await addCourse(testDb.db);
      await assign(testDb.db, course.id, member.id, { attendance: true });
      expect((await checkCourseAccess(course.id, 'attendance'))?.caps).toEqual(['view', 'attendance']);
      expect(await checkCourseAccess(course.id, 'marks')).toBeNull();
      expect(await checkCourseAccess(course.id, 'manage')).toBeNull();
    });

    it('grants marks only with the marks flag, and never manage', async () => {
      const member = await signInStaff({ role: 'assistant' });
      const course = await addCourse(testDb.db);
      await assign(testDb.db, course.id, member.id, { marks: true, attendance: true });
      expect((await checkCourseAccess(course.id, 'marks'))?.caps).toEqual(['view', 'attendance', 'marks']);
      expect(await checkCourseAccess(course.id, 'manage')).toBeNull();
      expect(await resolveCourseAccess(course.id, 'manage')).toEqual({ ok: false, reason: 'no-access' });
    });
  });

  describe('archived courses', () => {
    it('lets page guards through as read only', async () => {
      await signInStaff({ role: 'owner' });
      const course = await addCourse(testDb.db, { archived: true });
      for (const cap of ['view', 'attendance', 'marks', 'manage'] as const) {
        const access = await requireCourseAccess(course.id, cap);
        expect(access.readOnly).toBe(true);
      }
    });

    it('makes checks refuse everything except view, unless allowArchived is set', async () => {
      await signInStaff({ role: 'owner' });
      const course = await addCourse(testDb.db, { archived: true });
      expect((await checkCourseAccess(course.id, 'view'))?.readOnly).toBe(true);
      for (const cap of ['attendance', 'marks', 'manage'] as const) {
        expect(await checkCourseAccess(course.id, cap)).toBeNull();
        expect(await resolveCourseAccess(course.id, cap)).toEqual({ ok: false, reason: 'archived' });
        expect((await checkCourseAccess(course.id, cap, { allowArchived: true }))?.readOnly).toBe(true);
      }
    });

    it('reports no-access before archived for a capability the user lacks', async () => {
      const member = await signInStaff({ role: 'assistant' });
      const course = await addCourse(testDb.db, { archived: true });
      await assign(testDb.db, course.id, member.id, {});
      expect(await resolveCourseAccess(course.id, 'marks')).toEqual({ ok: false, reason: 'no-access' });
    });
  });

  describe('listAccessibleCourses', () => {
    it('lists active courses first, newest first, with caps per course', async () => {
      const owner = await addStaff(testDb.db, { role: 'owner' });
      const old = await addCourse(testDb.db, { section: 'old', createdAt: new Date('2026-01-01T00:00:00Z') });
      const recent = await addCourse(testDb.db, { section: 'recent', createdAt: new Date('2026-06-01T00:00:00Z') });
      const archivedNewest = await addCourse(testDb.db, { section: 'archived', archived: true, createdAt: new Date('2026-08-01T00:00:00Z') });
      const list = await listAccessibleCourses(safe(owner));
      const sections = list.filter((c) => [old.id, recent.id, archivedNewest.id].includes(c.id)).map((c) => c.section);
      expect(sections).toEqual(['recent', 'old', 'archived']);
      expect(list.every((c) => c.caps.length === 4)).toBe(true);
    });

    it('lists only assigned courses for an assistant', async () => {
      const assistant = await addStaff(testDb.db, { role: 'assistant' });
      const mine = await addCourse(testDb.db, { section: 'mine' });
      await addCourse(testDb.db, { section: 'not-mine' });
      await assign(testDb.db, mine.id, assistant.id, { marks: true });
      const list = await listAccessibleCourses(safe(assistant));
      expect(list).toHaveLength(1);
      expect(list[0]?.id).toBe(mine.id);
      expect(list[0]?.caps).toEqual(['view', 'marks']);
    });
  });
});
