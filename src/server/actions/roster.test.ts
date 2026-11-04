import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSession } from '@/lib/auth/session';
import { addCourse, addStaff, assign, pointAppAtDb, restoreApp, snapshotEnv, TestCookieJar } from '@/lib/auth/test-kit';
import { attendance, auditLog, authSessions, classSessions, enrollments, students } from '@/lib/db/schema';
import { newId } from '@/lib/ids';
import { createTestDb, type TestDb } from '@/test/db';
import { applyRoster } from '@/server/services/roster';
import {
  addStudent,
  applyRosterImport,
  issueCredentialsBatch,
  previewRosterImport,
  removeEnrollment,
  resetStudentPassword,
  setEnrollmentStatus,
  updateStudent,
} from './roster';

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

describe('roster actions', () => {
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

  async function setup() {
    const owner = await addStaff(testDb.db, { role: 'owner' });
    await createSession('staff', owner.id, { persistent: true });
    const course = await addCourse(testDb.db);
    const other = await addCourse(testDb.db, { code: 'CSE999' });
    const tag = newId().toUpperCase();
    const lower = tag.toLowerCase();
    const rows = [
      { studentCode: `A${tag}1`, name: 'First Person', email: `first.${lower}@example.edu`, serial: 1 },
      { studentCode: `A${tag}2`, name: 'Second Person', email: `second.${lower}@example.edu`, serial: 2 },
    ];
    await applyRoster(course.id, rows, { staffId: owner.id }, { pastSessionsStatusKey: null, updateExisting: false });
    await applyRoster(other.id, [{ studentCode: `B${tag}1`, name: 'Elsewhere', email: null, serial: 1 }], { staffId: owner.id }, { pastSessionsStatusKey: null, updateExisting: false });
    const enrolled = async (courseId: string) =>
      testDb.db.select({ id: enrollments.id, code: students.studentCode, status: enrollments.status }).from(enrollments).innerJoin(students, eq(students.id, enrollments.studentId)).where(eq(enrollments.courseId, courseId));
    return { owner, course, other, tag, lower, first: (await enrolled(course.id)).find((e) => e.code === rows[0]?.studentCode), foreign: (await enrolled(other.id))[0], enrolled };
  }

  it('updateStudent saves changes, refuses an email used elsewhere and writes an audit row', async () => {
    const { course, first, lower } = await setup();
    if (!first) throw new Error('missing enrollment');
    const taken = await updateStudent({ courseId: course.id, enrollmentId: first.id, name: 'First Person', email: `second.${lower}@example.edu`, serial: 1, note: '' });
    expect(taken).toMatchObject({ ok: false, error: 'That email is used by another student.', fieldErrors: { email: 'That email is used by another student.' } });

    const saved = await updateStudent({ courseId: course.id, enrollmentId: first.id, name: 'First Renamed', email: '', serial: 5, note: ' Sits at the front ' });
    expect(saved.ok).toBe(true);
    const [row] = await testDb.db.select({ name: students.name, email: students.email, serial: enrollments.serial, note: enrollments.note }).from(enrollments).innerJoin(students, eq(students.id, enrollments.studentId)).where(eq(enrollments.id, first.id));
    expect(row).toEqual({ name: 'First Renamed', email: null, serial: 5, note: 'Sits at the front' });
    const audits = await testDb.db.select().from(auditLog).where(and(eq(auditLog.courseId, course.id), eq(auditLog.action, 'roster.update')));
    expect(audits.length).toBeGreaterThan(0);
  });

  it('rejects enrollment ids from another course', async () => {
    const { course, foreign } = await setup();
    if (!foreign) throw new Error('missing enrollment');
    expect(await setEnrollmentStatus({ courseId: course.id, enrollmentIds: [foreign.id], status: 'withdrawn' })).toEqual({ ok: false, error: 'Not found.' });
    expect(await removeEnrollment({ courseId: course.id, enrollmentId: foreign.id })).toEqual({ ok: false, error: 'Not found.' });
    expect(await resetStudentPassword({ courseId: course.id, enrollmentId: foreign.id, sendEmail: false })).toEqual({ ok: false, error: 'Not found.' });
    expect(await issueCredentialsBatch({ courseId: course.id, enrollmentIds: [foreign.id] })).toEqual({ ok: false, error: 'Not found.' });
    expect(await updateStudent({ courseId: course.id, enrollmentId: foreign.id, name: 'X', email: '', serial: null, note: '' })).toEqual({ ok: false, error: 'Not found.' });
    const [still] = await testDb.db.select({ status: enrollments.status }).from(enrollments).where(eq(enrollments.id, foreign.id));
    expect(still?.status).toBe('active');
  });

  it('setEnrollmentStatus changes only the given enrollments', async () => {
    const { course, first, enrolled } = await setup();
    if (!first) throw new Error('missing enrollment');
    expect(await setEnrollmentStatus({ courseId: course.id, enrollmentIds: [first.id], status: 'withdrawn' })).toEqual({ ok: true, data: { changed: 1 } });
    expect((await enrolled(course.id)).map((e) => e.status).sort()).toEqual(['active', 'withdrawn']);
    expect(await setEnrollmentStatus({ courseId: course.id, enrollmentIds: [first.id], status: 'withdrawn' })).toEqual({ ok: true, data: { changed: 0 } });
    expect(await setEnrollmentStatus({ courseId: course.id, enrollmentIds: [first.id], status: 'active' })).toEqual({ ok: true, data: { changed: 1 } });
  });

  it('removeEnrollment refuses when attendance exists and removes a clean enrollment', async () => {
    const { owner, course, first, enrolled } = await setup();
    if (!first) throw new Error('missing enrollment');
    const sessionId = newId();
    await testDb.db.insert(classSessions).values({ id: sessionId, courseId: course.id, date: '2026-09-06', label: 'Lec-1', counts: true, position: 1 });
    await testDb.db.insert(attendance).values({ sessionId, enrollmentId: first.id, statusKey: 'P', updatedBy: owner.id });

    expect(await removeEnrollment({ courseId: course.id, enrollmentId: first.id })).toEqual({ ok: false, error: 'Has marks or attendance. Mark withdrawn instead.' });
    const second = (await enrolled(course.id)).find((e) => e.id !== first.id);
    if (!second) throw new Error('missing enrollment');
    const removed = await removeEnrollment({ courseId: course.id, enrollmentId: second.id });
    expect(removed.ok).toBe(true);
    expect((await enrolled(course.id)).map((e) => e.id)).toEqual([first.id]);
    const audits = await testDb.db.select().from(auditLog).where(and(eq(auditLog.courseId, course.id), eq(auditLog.action, 'roster.remove')));
    expect(audits.length).toBeGreaterThan(0);
  });

  it('addStudent adds one student and refuses duplicates and shared emails', async () => {
    const { course, tag, lower } = await setup();
    const input = { courseId: course.id, studentCode: `N${tag}`, name: 'Newcomer', email: `new.${lower}@example.edu`, serial: null };
    expect(await addStudent(input)).toMatchObject({ ok: true });
    expect(await addStudent(input)).toMatchObject({ ok: false, error: 'That student is already in this course.' });
    expect(await addStudent({ ...input, studentCode: `M${tag}` })).toMatchObject({ ok: false, error: 'That email is used by another student.', fieldErrors: { email: 'That email is used by another student.' } });
    expect(await addStudent({ ...input, studentCode: '', })).toMatchObject({ ok: false, fieldErrors: { studentCode: 'Enter the student ID.' } });
  });

  it('previewRosterImport does not write and applyRosterImport enrolls', async () => {
    const { course, tag, enrolled } = await setup();
    const rows = [{ studentCode: `P${tag}`, name: 'Pasted Person', email: null, serial: null }];
    const preview = await previewRosterImport({ courseId: course.id, rows });
    expect(preview).toMatchObject({ ok: true, data: { counts: { new: 1 } } });
    expect(await enrolled(course.id)).toHaveLength(2);
    const applied = await applyRosterImport({ courseId: course.id, rows, updateExisting: true, pastSessionsStatusKey: null });
    expect(applied).toMatchObject({ ok: true, data: { added: 1, redirectTo: `/courses/${course.id}/students` } });
    expect(await enrolled(course.id)).toHaveLength(3);
    expect(await previewRosterImport({ courseId: course.id, rows: [] })).toMatchObject({ ok: false });
  });

  it('resetStudentPassword returns the password once and stores only a hash', async () => {
    const { course, first } = await setup();
    if (!first) throw new Error('missing enrollment');
    const result = await resetStudentPassword({ courseId: course.id, enrollmentId: first.id, sendEmail: false });
    if (!result.ok) throw new Error(result.error);
    expect(result.data.password).toMatch(/^[a-z]{5}-\d{5}$/);
    expect(result.data.emailSent).toBe(false);
    const [row] = await testDb.db.select({ hash: students.passwordHash }).from(enrollments).innerJoin(students, eq(students.id, enrollments.studentId)).where(eq(enrollments.id, first.id));
    expect(row?.hash?.startsWith('scrypt$')).toBe(true);
    const audits = await testDb.db.select().from(auditLog).where(eq(auditLog.courseId, course.id));
    expect(audits.some((a) => a.summary.includes(result.data.password))).toBe(false);
  });

  it('issueCredentialsBatch accepts at most 10 ids', async () => {
    const { course, first } = await setup();
    if (!first) throw new Error('missing enrollment');
    expect(await issueCredentialsBatch({ courseId: course.id, enrollmentIds: Array.from({ length: 11 }, (_, i) => `id${i}`) })).toMatchObject({ ok: false });
    const ok = await issueCredentialsBatch({ courseId: course.id, enrollmentIds: [first.id] });
    expect(ok).toMatchObject({ ok: true, data: { rows: [{ enrollmentId: first.id }] } });
  });

  it('assistants cannot use roster actions', async () => {
    const { course, first } = await setup();
    if (!first) throw new Error('missing enrollment');
    theJar().clear();
    const helper = await addStaff(testDb.db, { role: 'assistant' });
    await assign(testDb.db, course.id, helper.id, { attendance: true, marks: true });
    await createSession('staff', helper.id, { persistent: true });
    expect(await setEnrollmentStatus({ courseId: course.id, enrollmentIds: [first.id], status: 'withdrawn' })).toEqual({ ok: false, error: 'You do not have access to this.' });
    expect(await resetStudentPassword({ courseId: course.id, enrollmentId: first.id, sendEmail: false })).toEqual({ ok: false, error: 'You do not have access to this.' });
  });
});
