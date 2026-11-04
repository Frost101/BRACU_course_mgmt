import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSession } from '@/lib/auth/session';
import { addCourse, addStaff, addStudent, assign, pointAppAtDb, restoreApp, snapshotEnv, TestCookieJar } from '@/lib/auth/test-kit';
import { auditLog, authSessions, courses, enrollments } from '@/lib/db/schema';
import { newId } from '@/lib/ids';
import { createTestDb, type TestDb } from '@/test/db';
import { setSpecialGrade } from './grades';

const holder = vi.hoisted(() => ({ jar: null as unknown }));

vi.mock('next/headers', async () => {
  const kit = await import('@/lib/auth/test-kit');
  const testJar = new kit.TestCookieJar();
  holder.jar = testJar;
  return { cookies: async () => testJar, headers: async () => new Headers() };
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

function theJar(): TestCookieJar {
  if (!(holder.jar instanceof TestCookieJar)) throw new Error('cookie jar missing');
  return holder.jar;
}

describe('setSpecialGrade', () => {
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
  afterEach(() => restoreApp(previous));

  async function enroll(courseId: string, status: 'active' | 'withdrawn' = 'active') {
    const student = await addStudent(testDb.db);
    const id = newId();
    await testDb.db.insert(enrollments).values({ id, courseId, studentId: student.id, status });
    return id;
  }

  async function setup() {
    const owner = await addStaff(testDb.db, { role: 'owner' });
    await createSession('staff', owner.id, { persistent: true });
    const course = await addCourse(testDb.db);
    const other = await addCourse(testDb.db, { code: 'CSE999' });
    return { owner, course, other };
  }

  const specialOf = async (id: string) =>
    (await testDb.db.select({ grade: enrollments.specialGrade }).from(enrollments).where(eq(enrollments.id, id)))[0]?.grade;

  it('sets, changes and clears the grade and audits each change', async () => {
    const { course } = await setup();
    const id = await enroll(course.id);
    expect(await setSpecialGrade({ courseId: course.id, enrollmentId: id, grade: 'I' })).toEqual({ ok: true, data: { grade: 'I' } });
    expect(await specialOf(id)).toBe('I');
    expect((await setSpecialGrade({ courseId: course.id, enrollmentId: id, grade: 'P' })).ok).toBe(true);
    expect(await specialOf(id)).toBe('P');
    expect((await setSpecialGrade({ courseId: course.id, enrollmentId: id, grade: null })).ok).toBe(true);
    expect(await specialOf(id)).toBeNull();
    const audits = await testDb.db.select().from(auditLog).where(and(eq(auditLog.courseId, course.id), eq(auditLog.action, 'grades.special')));
    expect(audits).toHaveLength(3);
  });

  it('writes no audit row when nothing changes', async () => {
    const { course } = await setup();
    const id = await enroll(course.id);
    expect((await setSpecialGrade({ courseId: course.id, enrollmentId: id, grade: null })).ok).toBe(true);
    const audits = await testDb.db.select().from(auditLog).where(and(eq(auditLog.courseId, course.id), eq(auditLog.action, 'grades.special')));
    expect(audits).toHaveLength(0);
  });

  it('refuses withdrawn students and enrollments of another course', async () => {
    const { course, other } = await setup();
    const withdrawn = await enroll(course.id, 'withdrawn');
    expect(await setSpecialGrade({ courseId: course.id, enrollmentId: withdrawn, grade: 'I' })).toEqual({ ok: false, error: 'Withdrawn students always show W.' });
    expect(await specialOf(withdrawn)).toBeNull();

    const foreign = await enroll(other.id);
    expect(await setSpecialGrade({ courseId: course.id, enrollmentId: foreign, grade: 'I' })).toEqual({ ok: false, error: 'Not found.' });
    expect(await specialOf(foreign)).toBeNull();
  });

  it('refuses archived courses, assistants and bad input', async () => {
    const { course, owner } = await setup();
    const id = await enroll(course.id);
    expect(await setSpecialGrade({ courseId: course.id, enrollmentId: id, grade: 'W' })).toMatchObject({ ok: false, error: 'Check the highlighted fields.' });

    const assistant = await addStaff(testDb.db, { role: 'assistant' });
    await assign(testDb.db, course.id, assistant.id, { attendance: true, marks: true });
    theJar().clear();
    await createSession('staff', assistant.id, { persistent: true });
    expect(await setSpecialGrade({ courseId: course.id, enrollmentId: id, grade: 'I' })).toEqual({ ok: false, error: 'You do not have access to this.' });

    theJar().clear();
    await createSession('staff', owner.id, { persistent: true });
    await testDb.db.update(courses).set({ archived: true }).where(eq(courses.id, course.id));
    expect((await setSpecialGrade({ courseId: course.id, enrollmentId: id, grade: 'I' })).ok).toBe(false);
    expect(await specialOf(id)).toBeNull();
  });
});
