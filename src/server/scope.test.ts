import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetDbCache } from '@/lib/db';
import { adjustments, classSessions, components, courses, enrollments, integrityCases, items, students } from '@/lib/db/schema';
import { resetEnvCache } from '@/lib/env';
import { newId } from '@/lib/ids';
import { createTestDb, type TestDb } from '@/test/db';
import { assertCourseRefs } from './scope';

type Ids = {
  courseId: string;
  enrollmentId: string;
  componentId: string;
  itemId: string;
  sessionId: string;
  adjustmentId: string;
  caseId: string;
};

const BULK = 1100;

describe('assertCourseRefs', () => {
  let testDb: TestDb;
  let mine: Ids;
  let theirs: Ids;
  let bulkEnrollmentIds: string[];
  const previousUrl = process.env.DATABASE_URL;
  const previousTurso = process.env.TURSO_DATABASE_URL;

  async function seedCourse(label: string): Promise<Ids> {
    const { db } = testDb;
    const ids: Ids = {
      courseId: newId(), enrollmentId: newId(), componentId: newId(), itemId: newId(),
      sessionId: newId(), adjustmentId: newId(), caseId: newId(),
    };
    const studentId = newId();
    await db.insert(courses).values({
      id: ids.courseId, code: label, title: label, section: '1', semester: 'Fall 2026', department: 'CSE', facultyName: 'Dr Test', settings: {},
    });
    await db.insert(students).values({ id: studentId, studentCode: `${label}-1`, name: `Student ${label}` });
    await db.insert(enrollments).values({ id: ids.enrollmentId, courseId: ids.courseId, studentId });
    await db.insert(components).values({
      id: ids.componentId, courseId: ids.courseId, name: 'Quiz', weight: 10, aggregation: 'sum', position: 0,
    });
    await db.insert(items).values({
      id: ids.itemId, courseId: ids.courseId, componentId: ids.componentId, name: 'Quiz 1', maxMarks: 10, position: 0,
    });
    await db.insert(classSessions).values({ id: ids.sessionId, courseId: ids.courseId, date: '2026-10-04', label: 'Lec-1', position: 0 });
    await db.insert(integrityCases).values({ id: ids.caseId, courseId: ids.courseId, enrollmentId: ids.enrollmentId, title: 'Case' });
    await db.insert(adjustments).values({
      id: ids.adjustmentId, courseId: ids.courseId, enrollmentId: ids.enrollmentId, points: 1, reason: 'Bonus',
    });
    return ids;
  }

  async function seedBulkEnrollments(courseId: string): Promise<string[]> {
    const ids: string[] = [];
    for (let start = 0; start < BULK; start += 300) {
      const rows = Array.from({ length: Math.min(300, BULK - start) }, (_, i) => ({
        studentId: newId(), enrollmentId: newId(), code: `bulk-${start + i}`,
      }));
      await testDb.db.insert(students).values(rows.map((r) => ({ id: r.studentId, studentCode: r.code, name: r.code })));
      await testDb.db.insert(enrollments).values(rows.map((r) => ({ id: r.enrollmentId, courseId, studentId: r.studentId })));
      ids.push(...rows.map((r) => r.enrollmentId));
    }
    return ids;
  }

  beforeAll(async () => {
    testDb = await createTestDb();
    process.env.DATABASE_URL = testDb.url;
    delete process.env.TURSO_DATABASE_URL;
    resetEnvCache();
    mine = await seedCourse('MINE');
    theirs = await seedCourse('THEIRS');
    bulkEnrollmentIds = await seedBulkEnrollments(mine.courseId);
  });

  afterAll(async () => {
    resetDbCache();
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
    if (previousTurso !== undefined) process.env.TURSO_DATABASE_URL = previousTurso;
    resetEnvCache();
    await testDb.cleanup();
  });

  it('accepts empty and missing refs', async () => {
    expect(await assertCourseRefs(mine.courseId, {})).toBe(true);
    expect(await assertCourseRefs(mine.courseId, { enrollmentIds: [], itemIds: [] })).toBe(true);
  });

  it('accepts ids of every kind that belong to the course', async () => {
    expect(
      await assertCourseRefs(mine.courseId, {
        enrollmentIds: [mine.enrollmentId],
        itemIds: [mine.itemId],
        sessionIds: [mine.sessionId],
        componentIds: [mine.componentId],
        adjustmentIds: [mine.adjustmentId],
        caseIds: [mine.caseId],
      }),
    ).toBe(true);
  });

  it('rejects an id from another course, for every kind', async () => {
    const cases: Array<[string, Parameters<typeof assertCourseRefs>[1]]> = [
      ['enrollment', { enrollmentIds: [mine.enrollmentId, theirs.enrollmentId] }],
      ['item', { itemIds: [theirs.itemId] }],
      ['session', { sessionIds: [theirs.sessionId] }],
      ['component', { componentIds: [theirs.componentId] }],
      ['adjustment', { adjustmentIds: [theirs.adjustmentId] }],
      ['case', { caseIds: [theirs.caseId] }],
    ];
    for (const [, refs] of cases) {
      expect(await assertCourseRefs(mine.courseId, refs)).toBe(false);
    }
  });

  it('rejects ids that do not exist', async () => {
    expect(await assertCourseRefs(mine.courseId, { itemIds: [newId()] })).toBe(false);
  });

  it('rejects one foreign id hidden among valid ones of other kinds', async () => {
    expect(
      await assertCourseRefs(mine.courseId, { enrollmentIds: [mine.enrollmentId], caseIds: [theirs.caseId] }),
    ).toBe(false);
  });

  it('treats duplicate ids as one', async () => {
    expect(
      await assertCourseRefs(mine.courseId, { enrollmentIds: [mine.enrollmentId, mine.enrollmentId, mine.enrollmentId] }),
    ).toBe(true);
  });

  it('checks lists longer than one chunk', async () => {
    const all = [...bulkEnrollmentIds, mine.enrollmentId];
    expect(await assertCourseRefs(mine.courseId, { enrollmentIds: all })).toBe(true);
    expect(await assertCourseRefs(mine.courseId, { enrollmentIds: [...all, theirs.enrollmentId] })).toBe(false);
  });
});
