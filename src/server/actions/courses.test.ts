import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSession } from '@/lib/auth/session';
import { addStaff, pointAppAtDb, restoreApp, snapshotEnv, TestCookieJar } from '@/lib/auth/test-kit';
import { auditLog, authSessions, classSessions, components, courses, items } from '@/lib/db/schema';
import { createTestDb, type TestDb } from '@/test/db';
import { insertCourseSnapshot, snapshotFromTemplate } from '@/server/services/course-snapshot';
import { createCourse } from './courses';

const holder = vi.hoisted(() => ({ jar: null as unknown }));

vi.mock('next/headers', async () => {
  const kit = await import('@/lib/auth/test-kit');
  const jar = new kit.TestCookieJar();
  holder.jar = jar;
  return { cookies: async () => jar, headers: async () => ({ get: () => null }) };
});
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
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

const ENV_NAMES = ['DATABASE_URL', 'TURSO_DATABASE_URL'];
const INFO = {
  code: ' cse 330 ',
  title: 'Databases',
  section: '2',
  season: 'Spring',
  year: '2027',
  department: 'CSE',
  facultyName: 'Dr Test',
  setup: 'bracu-theory',
  sourceCourseId: '',
  includeSessions: false,
};

describe('createCourse', () => {
  let testDb: TestDb;
  const previous = snapshotEnv(ENV_NAMES);

  function jar(): TestCookieJar {
    if (!(holder.jar instanceof TestCookieJar)) throw new Error('jar missing');
    return holder.jar;
  }

  async function signInAs(role: 'owner' | 'assistant') {
    const staff = await addStaff(testDb.db, { role });
    await createSession('staff', staff.id, { persistent: false });
    return staff;
  }

  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => {
    await testDb.cleanup();
  });
  beforeEach(async () => {
    pointAppAtDb(testDb.url);
    jar().clear();
    await testDb.db.delete(authSessions);
    await testDb.db.delete(auditLog);
  });
  afterEach(() => {
    restoreApp(previous);
  });

  it('creates a course from a template, unpublished, and goes to the roster import', async () => {
    await signInAs('owner');
    const result = await createCourse(INFO);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const created = await testDb.db.select().from(courses).where(eq(courses.code, 'CSE330'));
    expect(created).toHaveLength(1);
    const course = created[0];
    expect(course).toMatchObject({ section: '2', semester: 'Spring 2027', facultyName: 'Dr Test', archived: false });
    expect(result.data.redirectTo).toBe(`/courses/${course?.id}/students/import`);
    const comps = await testDb.db.select().from(components).where(eq(components.courseId, course?.id ?? ''));
    expect(comps.map((c) => c.weight).sort((a, b) => a - b)).toEqual([5, 15, 15, 25, 40]);
    const rows = await testDb.db.select().from(items).where(eq(items.courseId, course?.id ?? ''));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => !row.published)).toBe(true);
    const audits = await testDb.db.select().from(auditLog).where(eq(auditLog.courseId, course?.id ?? ''));
    expect(audits.map((a) => a.action)).toContain('course.create');
  });

  it('refuses a duplicate code, section and semester', async () => {
    await signInAs('owner');
    expect((await createCourse({ ...INFO, code: 'CSE331' })).ok).toBe(true);
    const again = await createCourse({ ...INFO, code: 'cse331' });
    expect(again).toMatchObject({ ok: false, error: 'That course already exists.' });
    expect(await testDb.db.select().from(courses).where(eq(courses.code, 'CSE331'))).toHaveLength(1);
  });

  it('refuses an assistant', async () => {
    await signInAs('assistant');
    const result = await createCourse({ ...INFO, code: 'CSE332' });
    expect(result.ok).toBe(false);
    expect(await testDb.db.select().from(courses).where(eq(courses.code, 'CSE332'))).toHaveLength(0);
  });

  it('reports invalid input as field errors', async () => {
    await signInAs('owner');
    const result = await createCourse({ ...INFO, code: '', year: '27' });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.fieldErrors).toMatchObject({ code: 'Enter the course code.', year: 'Enter a 4-digit year.' });
  });

  describe('copying', () => {
    let sourceId: string;
    beforeAll(async () => {
      pointAppAtDb(testDb.url);
      const base = snapshotFromTemplate('simple', { code: 'CSE111', title: 'Intro', section: '1', semester: 'Fall 2025', department: 'CSE', facultyName: 'Dr Old' });
      base.settings.portal.announcement = 'Old news';
      base.sessions = [
        { key: 'x1', date: '2025-09-01', label: 'Lec-1', topic: 'Start', counts: true, position: 0 },
        { key: 'x2', date: '2025-09-03', label: 'Lec-2', topic: null, counts: true, position: 1 },
      ];
      sourceId = (await insertCourseSnapshot(base, { staffId: null }, { includeData: false, includeSessions: true })).courseId;
      restoreApp(previous);
    });

    it('copies the structure with the schedule when asked', async () => {
      await signInAs('owner');
      const result = await createCourse({ ...INFO, code: 'CSE333', setup: 'copy', sourceCourseId: sourceId, includeSessions: true });
      expect(result.ok).toBe(true);
      const course = (await testDb.db.select().from(courses).where(eq(courses.code, 'CSE333')))[0];
      expect(course).toBeDefined();
      expect(course?.settings).toMatchObject({ portal: { announcement: '' } });
      const sessions = await testDb.db.select().from(classSessions).where(eq(classSessions.courseId, course?.id ?? ''));
      expect(sessions.map((s) => s.label).sort()).toEqual(['Lec-1', 'Lec-2']);
      const comps = await testDb.db.select().from(components).where(eq(components.courseId, course?.id ?? ''));
      expect(comps.map((c) => c.name).sort()).toEqual(['Final', 'Midterm', 'Quiz']);
    });

    it('leaves the schedule out by default', async () => {
      await signInAs('owner');
      const result = await createCourse({ ...INFO, code: 'CSE334', setup: 'copy', sourceCourseId: sourceId, includeSessions: false });
      expect(result.ok).toBe(true);
      const course = (await testDb.db.select().from(courses).where(eq(courses.code, 'CSE334')))[0];
      expect(await testDb.db.select().from(classSessions).where(eq(classSessions.courseId, course?.id ?? ''))).toHaveLength(0);
    });

    it('needs a source and rejects an unknown one', async () => {
      await signInAs('owner');
      const missing = await createCourse({ ...INFO, code: 'CSE335', setup: 'copy', sourceCourseId: '' });
      expect(missing.ok).toBe(false);
      if (!missing.ok) expect(missing.fieldErrors?.sourceCourseId).toBe('Choose a course to copy.');
      const unknown = await createCourse({ ...INFO, code: 'CSE335', setup: 'copy', sourceCourseId: 'nope' });
      expect(unknown).toMatchObject({ ok: false, error: 'Not found.' });
      expect(await testDb.db.select().from(courses).where(eq(courses.code, 'CSE335'))).toHaveLength(0);
    });
  });
});
