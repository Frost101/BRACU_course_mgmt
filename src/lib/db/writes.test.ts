import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@/test/db';
import { newId } from '@/lib/ids';
import type { Db } from './index';
import { attendance, classSessions, components, courses, enrollments, items, marks, students } from './schema';
import {
  deleteAttendanceStmts,
  deleteMarksStmts,
  runBatch,
  upsertAttendanceStmts,
  upsertMarksStmts,
} from './writes';

const STUDENT_COUNT = 1200;

type Seed = { courseId: string; itemId: string; sessionId: string; enrollmentIds: string[] };

async function seed(db: Db): Promise<Seed> {
  const courseId = newId();
  const componentId = newId();
  const itemId = newId();
  const sessionId = newId();
  await db.insert(courses).values({
    id: courseId, code: 'TST101', title: 'Test course', section: '1', semester: 'Fall 2026',
    department: 'CSE', facultyName: 'Dr Test', settings: {},
  });
  await db.insert(components).values({ id: componentId, courseId, name: 'Quiz', weight: 20, aggregation: 'sum', position: 0 });
  await db.insert(items).values({ id: itemId, courseId, componentId, name: 'Quiz 1', maxMarks: 20, position: 0 });
  await db.insert(classSessions).values({ id: sessionId, courseId, date: '2026-10-04', label: 'Lec-1', position: 0 });

  const enrollmentIds: string[] = [];
  for (let start = 0; start < STUDENT_COUNT; start += 300) {
    const batch = Array.from({ length: Math.min(300, STUDENT_COUNT - start) }, (_, offset) => {
      const n = start + offset;
      const studentId = newId();
      const enrollmentId = newId();
      enrollmentIds.push(enrollmentId);
      return { studentId, enrollmentId, code: String(10000000 + n) };
    });
    await db.insert(students).values(batch.map((b) => ({ id: b.studentId, studentCode: b.code, name: `Student ${b.code}` })));
    await db.insert(enrollments).values(batch.map((b) => ({ id: b.enrollmentId, courseId, studentId: b.studentId })));
  }
  return { courseId, itemId, sessionId, enrollmentIds };
}

describe('writes', () => {
  let testDb: TestDb;
  let data: Seed;
  const now = new Date('2026-10-05T10:00:00Z');
  const later = new Date('2026-10-06T10:00:00Z');

  beforeAll(async () => {
    testDb = await createTestDb();
    data = await seed(testDb.db);
  });
  afterAll(async () => {
    await testDb.cleanup();
  });

  const enrollmentAt = (index: number): string => {
    const id = data.enrollmentIds[index];
    if (id === undefined) throw new Error('missing seeded enrollment');
    return id;
  };

  it('runBatch ignores an empty list', async () => {
    await expect(runBatch(testDb.db, [])).resolves.toBeUndefined();
  });

  it('upserting the same mark twice updates it', async () => {
    const { db } = testDb;
    const key = { itemId: data.itemId, enrollmentId: enrollmentAt(0) };
    await runBatch(db, upsertMarksStmts(db, [{ ...key, score: 10, updatedBy: 'a' }], now));
    await runBatch(db, upsertMarksStmts(db, [{ ...key, score: 15.5, updatedBy: 'b' }], later));
    const rows = await db.select().from(marks).where(eq(marks.enrollmentId, key.enrollmentId));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ score: 15.5, updatedBy: 'b' });
    expect(rows[0]?.updatedAt.getTime()).toBe(later.getTime());
  });

  it('updates each row of a multi-row upsert with its own values', async () => {
    const { db } = testDb;
    const cells = [1, 2, 3].map((n) => ({ itemId: data.itemId, enrollmentId: enrollmentAt(n) }));
    await runBatch(db, upsertMarksStmts(db, cells.map((c, i) => ({ ...c, score: i + 1, updatedBy: null })), now));
    await runBatch(db, upsertMarksStmts(db, cells.map((c, i) => ({ ...c, score: (i + 1) * 10, updatedBy: 'x' })), later));
    const scores = await Promise.all(
      cells.map(async (c) => (await db.select().from(marks).where(eq(marks.enrollmentId, c.enrollmentId)))[0]?.score),
    );
    expect(scores).toEqual([10, 20, 30]);
  });

  it('deletes blank marks', async () => {
    const { db } = testDb;
    const cell = { itemId: data.itemId, enrollmentId: enrollmentAt(1) };
    await runBatch(db, deleteMarksStmts(db, [cell]));
    expect(await db.select().from(marks).where(eq(marks.enrollmentId, cell.enrollmentId))).toHaveLength(0);
    expect(await db.select().from(marks).where(eq(marks.enrollmentId, enrollmentAt(2)))).toHaveLength(1);
  });

  it('chunks more than 500 mark rows and keeps them all', async () => {
    const { db } = testDb;
    const rows = data.enrollmentIds.map((enrollmentId, i) => ({ itemId: data.itemId, enrollmentId, score: i % 20, updatedBy: null }));
    const stmts = upsertMarksStmts(db, rows, now);
    expect(stmts).toHaveLength(3);
    await runBatch(db, stmts);
    expect(await db.$count(marks)).toBe(STUDENT_COUNT);

    const deletes = deleteMarksStmts(db, rows.map(({ itemId, enrollmentId }) => ({ itemId, enrollmentId })));
    expect(deletes.length).toBeGreaterThan(1);
    await runBatch(db, deletes);
    expect(await db.$count(marks)).toBe(0);
  });

  it('upserts and deletes attendance, chunked', async () => {
    const { db } = testDb;
    const rows = data.enrollmentIds.map((enrollmentId) => ({ sessionId: data.sessionId, enrollmentId, statusKey: 'P', updatedBy: null }));
    const insertStmts = upsertAttendanceStmts(db, rows, now);
    expect(insertStmts).toHaveLength(3);
    await runBatch(db, insertStmts);
    expect(await db.$count(attendance)).toBe(STUDENT_COUNT);

    await runBatch(db, upsertAttendanceStmts(db, rows.slice(0, 2).map((r) => ({ ...r, statusKey: 'A', updatedBy: 'z' })), later));
    const changed = await db.select().from(attendance).where(eq(attendance.enrollmentId, enrollmentAt(0)));
    expect(changed[0]).toMatchObject({ statusKey: 'A', updatedBy: 'z' });
    const untouched = await db.select().from(attendance).where(eq(attendance.enrollmentId, enrollmentAt(5)));
    expect(untouched[0]?.statusKey).toBe('P');

    await runBatch(db, deleteAttendanceStmts(db, rows.map(({ sessionId, enrollmentId }) => ({ sessionId, enrollmentId }))));
    expect(await db.$count(attendance)).toBe(0);
  });

  it('returns no statements for no rows', () => {
    expect(upsertMarksStmts(testDb.db, [], now)).toEqual([]);
    expect(deleteAttendanceStmts(testDb.db, [])).toEqual([]);
  });
});
