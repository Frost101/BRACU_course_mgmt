import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@/test/db';
import { newId } from '@/lib/ids';
import {
  deleteComponentStmts,
  deleteCourseStmts,
  deleteEnrollmentStmts,
  deleteIntegrityCaseStmts,
  deleteItemStmts,
  deleteSessionStmts,
  deleteStudentStmts,
} from './deletes';
import type { Db } from './index';
import {
  adjustments,
  attendance,
  auditLog,
  authSessions,
  classSessions,
  components,
  courseStaff,
  courses,
  emailLog,
  enrollments,
  integrityCases,
  items,
  marks,
  passwordResets,
  staff,
  students,
} from './schema';
import { runBatch } from './writes';

type Seeded = {
  courseId: string;
  studentIds: [string, string];
  enrollmentIds: [string, string];
  quizId: string;
  midId: string;
  itemIds: [string, string, string];
  sessionIds: [string, string];
  caseId: string;
  totalAdjustmentId: string;
  quizAdjustmentId: string;
  caseAdjustmentId: string;
};

type Counts = Record<'marks' | 'attendance' | 'adjustments' | 'cases' | 'items' | 'components' | 'sessions' | 'enrollments' | 'courseStaff' | 'courses', number>;

function pair<T>(make: () => T): [T, T] {
  return [make(), make()];
}

async function seedCourse(db: Db, code: string, existingStudentIds?: [string, string]): Promise<Seeded> {
  const courseId = newId();
  const studentIds = existingStudentIds ?? pair(newId);
  const enrollmentIds = pair(newId);
  const [quizId, midId] = pair(newId);
  const itemIds: [string, string, string] = [newId(), newId(), newId()];
  const sessionIds = pair(newId);
  const caseId = newId();
  const [totalAdjustmentId, quizAdjustmentId, caseAdjustmentId] = [newId(), newId(), newId()];
  const staffId = newId();

  await db.insert(courses).values({
    id: courseId, code, title: `Course ${code}`, section: '1', semester: 'Fall 2026', department: 'CSE', facultyName: 'Dr Test', settings: {},
  });
  await db.insert(staff).values({
    id: staffId, name: 'Assistant', email: `${staffId}@example.test`, passwordHash: 'x', role: 'assistant',
  });
  await db.insert(courseStaff).values({ courseId, staffId, canMarks: true });
  if (!existingStudentIds) {
    await db.insert(students).values(
      studentIds.map((id, i) => ({ id, studentCode: `${code}-${i}`, name: `Student ${code} ${i}`, email: `${id}@example.test` })),
    );
  }
  await db.insert(enrollments).values(enrollmentIds.map((id, i) => ({ id, courseId, studentId: studentIds[i] ?? '' })));
  await db.insert(components).values([
    { id: quizId, courseId, name: 'Quiz', weight: 15, aggregation: 'best_n', bestN: 3, position: 0 },
    { id: midId, courseId, name: 'Mid', weight: 25, aggregation: 'sum', position: 1 },
  ]);
  await db.insert(items).values([
    { id: itemIds[0], courseId, componentId: quizId, name: 'Quiz 1', maxMarks: 20, position: 0 },
    { id: itemIds[1], courseId, componentId: quizId, name: 'Quiz 2', maxMarks: 20, position: 1 },
    { id: itemIds[2], courseId, componentId: midId, name: 'Q1', maxMarks: 30, position: 0 },
  ]);
  await db.insert(marks).values(
    itemIds.flatMap((itemId) => enrollmentIds.map((enrollmentId) => ({ itemId, enrollmentId, score: 5 }))),
  );
  await db.insert(classSessions).values(
    sessionIds.map((id, i) => ({ id, courseId, date: `2026-10-0${i + 1}`, label: `Lec-${i + 1}`, position: i })),
  );
  await db.insert(attendance).values(
    sessionIds.flatMap((sessionId) => enrollmentIds.map((enrollmentId) => ({ sessionId, enrollmentId, statusKey: 'P' }))),
  );
  await db.insert(integrityCases).values({
    id: caseId, courseId, enrollmentId: enrollmentIds[0], itemId: itemIds[0], title: 'Copied answer', similarity: 40,
    status: 'penalized', penaltyPoints: 2, penaltyComponentId: midId,
  });
  await db.insert(adjustments).values([
    { id: totalAdjustmentId, courseId, enrollmentId: enrollmentIds[0], componentId: null, points: 1, reason: 'Bonus' },
    { id: quizAdjustmentId, courseId, enrollmentId: enrollmentIds[1], componentId: quizId, points: 1, reason: 'Quiz bonus' },
    { id: caseAdjustmentId, courseId, enrollmentId: enrollmentIds[0], componentId: midId, points: -2, reason: 'Academic integrity', integrityCaseId: caseId },
  ]);
  return { courseId, studentIds, enrollmentIds, quizId, midId, itemIds, sessionIds, caseId, totalAdjustmentId, quizAdjustmentId, caseAdjustmentId };
}

async function counts(db: Db, seeded: Seeded): Promise<Counts> {
  const { courseId } = seeded;
  const itemRows = await db.select({ id: items.id }).from(items).where(eq(items.courseId, courseId));
  const sessionRows = await db.select({ id: classSessions.id }).from(classSessions).where(eq(classSessions.courseId, courseId));
  const itemIds = itemRows.map((r) => r.id);
  const sessionIds = sessionRows.map((r) => r.id);
  const markCount = itemIds.length === 0 ? 0 : await db.$count(marks, inArray(marks.itemId, itemIds));
  const attendanceCount = sessionIds.length === 0 ? 0 : await db.$count(attendance, inArray(attendance.sessionId, sessionIds));
  return {
    marks: markCount,
    attendance: attendanceCount,
    adjustments: await db.$count(adjustments, eq(adjustments.courseId, courseId)),
    cases: await db.$count(integrityCases, eq(integrityCases.courseId, courseId)),
    items: itemIds.length,
    components: await db.$count(components, eq(components.courseId, courseId)),
    sessions: sessionIds.length,
    enrollments: await db.$count(enrollments, eq(enrollments.courseId, courseId)),
    courseStaff: await db.$count(courseStaff, eq(courseStaff.courseId, courseId)),
    courses: await db.$count(courses, eq(courses.id, courseId)),
  };
}

const FULL: Counts = {
  marks: 6, attendance: 4, adjustments: 3, cases: 1, items: 3, components: 2, sessions: 2, enrollments: 2, courseStaff: 1, courses: 1,
};

describe('delete builders', () => {
  let testDb: TestDb;
  let db: Db;

  beforeAll(async () => {
    testDb = await createTestDb();
    db = testDb.db;
  });
  afterAll(async () => {
    await testDb.cleanup();
  });

  async function expectNoForeignKeyProblems(): Promise<void> {
    const result = await testDb.client.execute('PRAGMA foreign_key_check');
    expect(result.rows).toEqual([]);
  }

  /** Seeds the target course and a bystander, runs the builder on the target, returns both. */
  async function run(build: (s: Seeded) => ReturnType<typeof deleteCourseStmts>) {
    const target = await seedCourse(db, `T${newId()}`);
    const other = await seedCourse(db, `O${newId()}`);
    await runBatch(db, build(target));
    expect(await counts(db, other)).toEqual(FULL);
    await expectNoForeignKeyProblems();
    return { target, other };
  }

  it('enforces foreign keys on file databases', async () => {
    const result = await testDb.client.execute('PRAGMA foreign_keys');
    expect(result.rows[0]?.[0]).toBe(1);
  });

  it('deletes an item with its marks and detaches integrity cases', async () => {
    const { target } = await run((s) => deleteItemStmts(db, s.courseId, s.itemIds[0]));
    expect(await counts(db, target)).toEqual({ ...FULL, marks: 4, items: 2 });
    const [row] = await db.select().from(integrityCases).where(eq(integrityCases.id, target.caseId));
    expect(row?.itemId).toBeNull();
  });

  it('deletes a component, its items and marks, and moves adjustments to the total', async () => {
    const { target } = await run((s) => deleteComponentStmts(db, s.courseId, s.quizId));
    expect(await counts(db, target)).toEqual({ ...FULL, marks: 2, items: 1, components: 1 });
    const [quizAdjustment] = await db.select().from(adjustments).where(eq(adjustments.id, target.quizAdjustmentId));
    expect(quizAdjustment).toBeDefined();
    expect(quizAdjustment?.componentId).toBeNull();
    const [row] = await db.select().from(integrityCases).where(eq(integrityCases.id, target.caseId));
    expect(row?.itemId).toBeNull();
  });

  it('clears the penalty component of cases when that component is deleted', async () => {
    const { target } = await run((s) => deleteComponentStmts(db, s.courseId, s.midId));
    const [row] = await db.select().from(integrityCases).where(eq(integrityCases.id, target.caseId));
    expect(row?.penaltyComponentId).toBeNull();
    const [linked] = await db.select().from(adjustments).where(eq(adjustments.id, target.caseAdjustmentId));
    expect(linked?.componentId).toBeNull();
    expect((await counts(db, target)).components).toBe(1);
  });

  it('deletes an integrity case with its linked adjustment only', async () => {
    const { target } = await run((s) => deleteIntegrityCaseStmts(db, s.courseId, s.caseId));
    expect(await counts(db, target)).toEqual({ ...FULL, cases: 0, adjustments: 2 });
    expect(await db.$count(adjustments, eq(adjustments.id, target.caseAdjustmentId))).toBe(0);
  });

  it('deletes a session with its attendance', async () => {
    const { target } = await run((s) => deleteSessionStmts(db, s.courseId, s.sessionIds[0]));
    expect(await counts(db, target)).toEqual({ ...FULL, attendance: 2, sessions: 1 });
  });

  it('deletes an enrollment with everything attached to it', async () => {
    const { target } = await run((s) => deleteEnrollmentStmts(db, s.courseId, s.enrollmentIds[0]));
    expect(await counts(db, target)).toEqual({
      ...FULL, marks: 3, attendance: 2, adjustments: 1, cases: 0, enrollments: 1,
    });
  });

  it('deletes a whole course but keeps audit and email log rows', async () => {
    const courseId = newId();
    await db.insert(auditLog).values({ id: newId(), courseId, actorType: 'system', action: 'test', summary: '{}' });
    await db.insert(emailLog).values({ id: newId(), courseId, toEmail: 'a@example.test', kind: 'test', subject: 's', status: 'sent' });
    const target = await seedCourse(db, `T${newId()}`);
    await db.insert(auditLog).values({ id: newId(), courseId: target.courseId, actorType: 'system', action: 'test', summary: '{}' });
    const { other } = await run(() => deleteCourseStmts(db, target.courseId));
    expect(await counts(db, target)).toEqual({
      marks: 0, attendance: 0, adjustments: 0, cases: 0, items: 0, components: 0, sessions: 0, enrollments: 0, courseStaff: 0, courses: 0,
    });
    expect(await db.$count(auditLog, eq(auditLog.courseId, target.courseId))).toBe(1);
    expect(await db.$count(auditLog, eq(auditLog.courseId, courseId))).toBe(1);
    expect(await db.$count(students, inArray(students.id, target.studentIds))).toBe(2);
    expect(await counts(db, other)).toEqual(FULL);
  });

  it('deletes a student, their enrollments in every course and their sign-in rows', async () => {
    const first = await seedCourse(db, `T${newId()}`);
    const second = await seedCourse(db, `S${newId()}`, first.studentIds);
    const bystander = await seedCourse(db, `O${newId()}`);
    const [studentId] = first.studentIds;
    if (studentId === undefined) throw new Error('missing student');
    const now = new Date();
    await db.insert(authSessions).values([
      { id: newId(), userType: 'student', userId: studentId, expiresAt: now },
      { id: 'staff-same-id', userType: 'staff', userId: studentId, expiresAt: now },
    ]);
    await db.insert(passwordResets).values({ id: newId(), userType: 'student', userId: studentId, tokenHash: newId(), expiresAt: now });
    await db.insert(emailLog).values({ id: newId(), studentId, toEmail: 'a@example.test', kind: 'reset', subject: 's', status: 'sent' });

    await runBatch(db, deleteStudentStmts(db, studentId));

    expect(await db.$count(students, eq(students.id, studentId))).toBe(0);
    expect(await db.$count(enrollments, eq(enrollments.studentId, studentId))).toBe(0);
    for (const seeded of [first, second]) {
      expect(await counts(db, seeded)).toEqual({
        ...FULL, marks: 3, attendance: 2, adjustments: 1, cases: 0, enrollments: 1,
      });
    }
    expect(await counts(db, bystander)).toEqual(FULL);
    expect(await db.$count(authSessions, and(eq(authSessions.userId, studentId), eq(authSessions.userType, 'student')))).toBe(0);
    expect(await db.$count(authSessions, eq(authSessions.id, 'staff-same-id'))).toBe(1);
    expect(await db.$count(passwordResets, eq(passwordResets.userId, studentId))).toBe(0);
    expect(await db.$count(emailLog, eq(emailLog.studentId, studentId))).toBe(0);
    await expectNoForeignKeyProblems();
  });

  it('does not touch another course when the course id does not match', async () => {
    const owner = await seedCourse(db, `T${newId()}`);
    const stranger = await seedCourse(db, `O${newId()}`);
    await runBatch(db, [
      ...deleteItemStmts(db, stranger.courseId, owner.itemIds[0]),
      ...deleteComponentStmts(db, stranger.courseId, owner.quizId),
      ...deleteEnrollmentStmts(db, stranger.courseId, owner.enrollmentIds[0]),
      ...deleteSessionStmts(db, stranger.courseId, owner.sessionIds[0]),
      ...deleteIntegrityCaseStmts(db, stranger.courseId, owner.caseId),
    ]);
    expect(await counts(db, owner)).toEqual(FULL);
  });
});
