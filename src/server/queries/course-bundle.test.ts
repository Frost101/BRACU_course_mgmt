import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb, resetDbCache } from '@/lib/db';
import { courses, students } from '@/lib/db/schema';
import { resetEnvCache } from '@/lib/env';
import type { CourseSnapshot } from '@/lib/snapshot';
import { createTestDb, type TestDb } from '@/test/db';
import { insertCourseSnapshot, snapshotFromTemplate } from '@/server/services/course-snapshot';
import { computeBundle, loadCourseBundle } from './course-bundle';

const HASH = 'scrypt$16384$8$5$c2FsdA$SECRETHASHVALUE';

function snapshot(): CourseSnapshot {
  const base = snapshotFromTemplate('simple', { code: 'CSE220', title: 'Data Structures', section: '1', semester: 'Fall 2026', department: 'CSE', facultyName: 'Dr Test' });
  return {
    ...base,
    items: base.items.map((item) => ({ ...item, published: item.key === 'quiz-1' || item.key === 'midterm-1' })),
    sessions: [
      { key: 'x2', date: '2026-09-08', label: 'Lec-2', topic: null, counts: true, position: 1 },
      { key: 'x1', date: '2026-09-06', label: 'Lec-1', topic: 'Intro', counts: true, position: 0 },
    ],
    students: [
      { key: 's1', studentCode: '24400003', name: 'Zara Chowdhury', email: 'zara@example.edu' },
      { key: 's2', studentCode: '24400001', name: 'Arif Hossain', email: null },
      { key: 's3', studentCode: '24400002', name: 'Bushra Akter', email: null },
      { key: 's4', studentCode: '24400004', name: 'Dilruba Sultana', email: null },
    ],
    enrollments: [
      { key: 'e1', studentKey: 's1', serial: 2, status: 'active', specialGrade: null, note: 'Sits in front' },
      { key: 'e2', studentKey: 's2', serial: null, status: 'active', specialGrade: null, note: null },
      { key: 'e3', studentKey: 's3', serial: 1, status: 'active', specialGrade: 'P', note: null },
      { key: 'e4', studentKey: 's4', serial: null, status: 'withdrawn', specialGrade: null, note: null },
    ],
    marks: [
      { itemKey: 'quiz-1', enrollmentKey: 'e1', score: 9 },
      { itemKey: 'midterm-1', enrollmentKey: 'e1', score: 24 },
      { itemKey: 'quiz-1', enrollmentKey: 'e3', score: 5 },
    ],
    attendance: [
      { sessionKey: 'x1', enrollmentKey: 'e1', statusKey: 'P' },
      { sessionKey: 'x1', enrollmentKey: 'e3', statusKey: 'A' },
    ],
    adjustments: [{ key: 'a1', enrollmentKey: 'e1', componentKey: null, points: 1.5, reason: 'Participation', visibleToStudent: true }],
    integrityCases: [
      { key: 'k1', enrollmentKey: 'e3', itemKey: 'quiz-1', title: 'Copied quiz', similarity: 55, aiPercent: 10, link: 'https://example.edu/r/1', status: 'open', penaltyPoints: null, penaltyComponentKey: null, note: 'Talk first' },
    ],
  };
}

describe('loadCourseBundle', () => {
  let testDb: TestDb;
  let courseId: string;
  const previous = { database: process.env.DATABASE_URL, turso: process.env.TURSO_DATABASE_URL };

  beforeAll(async () => {
    testDb = await createTestDb();
    process.env.DATABASE_URL = testDb.url;
    delete process.env.TURSO_DATABASE_URL;
    resetEnvCache();
    resetDbCache();
    ({ courseId } = await insertCourseSnapshot(snapshot(), { staffId: null }, { includeData: true }));
    await getDb().update(students).set({ passwordHash: HASH, passwordSetAt: new Date(), lastLoginAt: new Date(1_790_000_000_000) }).where(eq(students.studentCode, '24400003'));
  });
  beforeEach(() => {
    process.env.DATABASE_URL = testDb.url;
    delete process.env.TURSO_DATABASE_URL;
    resetEnvCache();
    resetDbCache();
  });
  afterEach(() => {
    resetDbCache();
    if (previous.database === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous.database;
    if (previous.turso !== undefined) process.env.TURSO_DATABASE_URL = previous.turso;
    resetEnvCache();
  });
  afterAll(async () => {
    await testDb.cleanup();
  });

  it('returns the course with students ordered by serial (nulls last) then ID', async () => {
    const bundle = await loadCourseBundle(courseId);
    expect(bundle.course).toMatchObject({ id: courseId, code: 'CSE220', section: '1', semester: 'Fall 2026', archived: false });
    expect(typeof bundle.course.createdAt).toBe('number');
    expect(typeof bundle.course.updatedAt).toBe('number');
    expect(bundle.students.map((s) => s.studentCode)).toEqual(['24400002', '24400003', '24400001', '24400004']);
    expect(bundle.students.map((s) => s.serial)).toEqual([1, 2, null, null]);
    expect(bundle.students[1]).toMatchObject({ name: 'Zara Chowdhury', email: 'zara@example.edu', note: 'Sits in front', hasPassword: true, lastLoginAt: 1_790_000_000_000 });
    expect(bundle.students[0]).toMatchObject({ specialGrade: 'P', hasPassword: false, lastLoginAt: null });
    expect(bundle.students[3]?.status).toBe('withdrawn');
  });

  it('orders components, items and sessions and keeps only the course rows', async () => {
    const bundle = await loadCourseBundle(courseId);
    expect(bundle.components.map((c) => c.name)).toEqual(['Quiz', 'Midterm', 'Final']);
    const positions = bundle.items.map((i) => i.position);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(bundle.items.find((i) => i.name === 'Quiz 1')).toMatchObject({ published: true, maxMarks: 10, coTag: null, date: null });
    expect(bundle.sessions.map((s) => s.label)).toEqual(['Lec-1', 'Lec-2']);
    expect(bundle.sessions[0]).toMatchObject({ topic: 'Intro', counts: true });
    expect(bundle.marks).toHaveLength(3);
    expect(bundle.attendance).toHaveLength(2);
    expect(bundle.adjustments).toHaveLength(1);
    expect(bundle.adjustments[0]).toMatchObject({ points: 1.5, reason: 'Participation', visibleToStudent: true, integrityCaseId: null, componentId: null });
    expect(typeof bundle.adjustments[0]?.createdAt).toBe('number');
    expect(bundle.integrityCases[0]).toMatchObject({ title: 'Copied quiz', link: 'https://example.edu/r/1', status: 'open' });
    expect(bundle.settings.version).toBe(1);
  });

  it('never contains a password hash and is plain JSON', async () => {
    const bundle = await loadCourseBundle(courseId);
    const text = JSON.stringify(bundle);
    expect(text).not.toContain(HASH);
    expect(text).not.toContain('SECRETHASHVALUE');
    expect(text.toLowerCase()).not.toContain('passwordhash');
    expect(JSON.parse(text)).toEqual(bundle);
  });

  it('reflects the archived flag', async () => {
    await getDb().update(courses).set({ archived: true }).where(eq(courses.id, courseId));
    expect((await loadCourseBundle(courseId)).course.archived).toBe(true);
    await getDb().update(courses).set({ archived: false }).where(eq(courses.id, courseId));
    expect((await loadCourseBundle(courseId)).course.archived).toBe(false);
  });

  it('throws when the course does not exist', async () => {
    await expect(loadCourseBundle('missing')).rejects.toThrow('Course not found');
  });

  it('computes staff and student results', async () => {
    const bundle = await loadCourseBundle(courseId);
    const staff = computeBundle(bundle, 'staff');
    const student = computeBundle(bundle, 'student');
    const zara = bundle.students.find((s) => s.studentCode === '24400003');
    expect(zara).toBeDefined();
    const id = zara?.enrollmentId ?? '';
    // Quiz: best 3 of 4 at weight 20, so quiz 1 alone (9/10) gives 20 * 0.9 / 3 = 6. Midterm 24/30 * 30 = 24. Bonus 1.5.
    expect(staff.grades.results[id]?.earned).toBeCloseTo(31.5, 5);
    expect(student.grades.results[id]?.earned).toBeCloseTo(31.5, 5);
    expect(Object.keys(staff.grades.results)).toHaveLength(4);
    expect(staff.attendance.heldSessionIds).toHaveLength(1);
    expect(staff.attendance.students[id]?.percent).toBe(100);
  });
});
