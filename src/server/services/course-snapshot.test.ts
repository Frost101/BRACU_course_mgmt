import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { getDb, resetDbCache } from '@/lib/db';
import {
  adjustments,
  attendance,
  auditLog,
  classSessions,
  components,
  courses,
  enrollments,
  integrityCases,
  items,
  marks,
  students,
} from '@/lib/db/schema';
import { runBatch } from '@/lib/db/writes';
import { resetEnvCache } from '@/lib/env';
import { newId } from '@/lib/ids';
import { DEFAULT_COURSE_SETTINGS } from '@/lib/settings/course-settings';
import type { CourseSnapshot } from '@/lib/snapshot';
import { createTestDb, type TestDb } from '@/test/db';
import { exportCourseSnapshot, insertCourseSnapshot, SnapshotValidationError, snapshotFromTemplate } from './course-snapshot';

vi.mock('@/lib/db/writes', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/db/writes')>();
  return { ...actual, runBatch: vi.fn(actual.runBatch) };
});

const info = { code: 'CSE 220', title: 'Data Structures', section: '1', semester: 'Fall 26', department: 'CSE', facultyName: 'Dr Test' };

function fullSnapshot(): CourseSnapshot {
  const base = snapshotFromTemplate('simple', info);
  return {
    ...base,
    sessions: [
      { key: 'x1', date: '2026-09-06', label: 'Lec-1', topic: 'Arrays', counts: true, position: 0 },
      { key: 'x2', date: '2026-09-08', label: 'Lec-2', topic: null, counts: true, position: 1 },
      { key: 'x3', date: '2026-09-13', label: 'Lec-3', topic: null, counts: true, position: 2 },
    ],
    students: [
      { key: 's1', studentCode: '24300001', name: 'Ayesha Rahman', email: 'ayesha@example.edu' },
      { key: 's2', studentCode: '24300002', name: 'Rafi Ahmed', email: 'taken@example.edu' },
      { key: 's3', studentCode: '24300003', name: 'Nusrat Jahan', email: null },
    ],
    enrollments: [
      { key: 'e1', studentKey: 's1', serial: 1, status: 'active', specialGrade: null, note: 'Private note' },
      { key: 'e2', studentKey: 's2', serial: 2, status: 'active', specialGrade: 'I', note: null },
      { key: 'e3', studentKey: 's3', serial: 3, status: 'withdrawn', specialGrade: null, note: null },
    ],
    marks: [
      { itemKey: 'quiz-1', enrollmentKey: 'e1', score: 8 },
      { itemKey: 'quiz-2', enrollmentKey: 'e1', score: 9.5 },
      { itemKey: 'quiz-1', enrollmentKey: 'e2', score: 4 },
      { itemKey: 'midterm-1', enrollmentKey: 'e1', score: 25 },
    ],
    attendance: [
      { sessionKey: 'x1', enrollmentKey: 'e1', statusKey: 'P' },
      { sessionKey: 'x1', enrollmentKey: 'e2', statusKey: 'A' },
      { sessionKey: 'x2', enrollmentKey: 'e1', statusKey: 'L' },
    ],
    adjustments: [
      { key: 'a1', enrollmentKey: 'e1', componentKey: null, points: 2, reason: 'Class participation', visibleToStudent: true },
      { key: 'a2', enrollmentKey: 'e2', componentKey: 'quiz', points: -3, reason: 'Academic integrity: Quiz 1 copy', visibleToStudent: false, caseKey: 'k1' },
    ],
    integrityCases: [
      {
        key: 'k1',
        enrollmentKey: 'e2',
        itemKey: 'quiz-1',
        title: 'Quiz 1 copy',
        similarity: 64,
        aiPercent: null,
        link: 'https://example.edu/report/1',
        status: 'penalized',
        penaltyPoints: 3,
        penaltyComponentKey: 'quiz',
        note: 'Warned in class',
      },
    ],
  };
}

describe('course snapshot service', () => {
  let testDb: TestDb;
  const previous = { database: process.env.DATABASE_URL, turso: process.env.TURSO_DATABASE_URL };
  const actor = { staffId: null };

  beforeAll(async () => {
    testDb = await createTestDb();
  });
  beforeEach(() => {
    process.env.DATABASE_URL = testDb.url;
    delete process.env.TURSO_DATABASE_URL;
    resetEnvCache();
    resetDbCache();
  });
  afterEach(() => {
    resetDbCache();
    vi.mocked(runBatch).mockClear();
    if (previous.database === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous.database;
    if (previous.turso !== undefined) process.env.TURSO_DATABASE_URL = previous.turso;
    resetEnvCache();
  });
  afterAll(async () => {
    await testDb.cleanup();
  });

  async function countsOf(courseId: string) {
    const db = getDb();
    const sessionIds = (await db.select({ id: classSessions.id }).from(classSessions).where(eq(classSessions.courseId, courseId))).map((r) => r.id);
    const itemIds = (await db.select({ id: items.id }).from(items).where(eq(items.courseId, courseId))).map((r) => r.id);
    return {
      components: (await db.select().from(components).where(eq(components.courseId, courseId))).length,
      items: itemIds.length,
      sessions: sessionIds.length,
      enrollments: (await db.select().from(enrollments).where(eq(enrollments.courseId, courseId))).length,
      marks: itemIds.length ? (await db.select().from(marks).where(inArray(marks.itemId, itemIds))).length : 0,
      attendance: sessionIds.length ? (await db.select().from(attendance).where(inArray(attendance.sessionId, sessionIds))).length : 0,
      adjustments: (await db.select().from(adjustments).where(eq(adjustments.courseId, courseId))).length,
      cases: (await db.select().from(integrityCases).where(eq(integrityCases.courseId, courseId))).length,
    };
  }

  async function idsOf(courseId: string): Promise<string[]> {
    const db = getDb();
    const lists = await Promise.all([
      db.select({ id: components.id }).from(components).where(eq(components.courseId, courseId)),
      db.select({ id: items.id }).from(items).where(eq(items.courseId, courseId)),
      db.select({ id: classSessions.id }).from(classSessions).where(eq(classSessions.courseId, courseId)),
      db.select({ id: enrollments.id }).from(enrollments).where(eq(enrollments.courseId, courseId)),
      db.select({ id: adjustments.id }).from(adjustments).where(eq(adjustments.courseId, courseId)),
      db.select({ id: integrityCases.id }).from(integrityCases).where(eq(integrityCases.courseId, courseId)),
    ]);
    return [courseId, ...lists.flat().map((r) => r.id)];
  }

  describe('snapshotFromTemplate', () => {
    it('inserts the bracu-theory template as a new course', async () => {
      const snapshot = snapshotFromTemplate('bracu-theory', info);
      const { courseId, warnings } = await insertCourseSnapshot(snapshot, { staffId: null }, { includeData: false });
      expect(warnings).toEqual([]);
      const db = getDb();
      const [course] = await db.select().from(courses).where(eq(courses.id, courseId));
      expect(course).toMatchObject({ code: 'CSE220', semester: 'Fall 2026', section: '1', archived: false });
      expect(course?.settings).toEqual(DEFAULT_COURSE_SETTINGS);
      const comps = await db.select().from(components).where(eq(components.courseId, courseId)).orderBy(components.position);
      expect(comps.map((c) => c.name)).toEqual(['Quiz', 'Assignment', 'Project', 'Midterm', 'Final']);
      expect(comps.reduce((sum, c) => sum + c.weight, 0)).toBe(100);
      expect(comps.find((c) => c.name === 'Final')?.capAtWeight).toBe(false);
      expect(comps.find((c) => c.name === 'Quiz')).toMatchObject({ aggregation: 'best_n', bestN: 3 });
      const rows = await db.select().from(items).where(eq(items.courseId, courseId));
      expect(rows.length).toBe(16);
      expect(rows.some((i) => i.published)).toBe(false);
      expect(rows.find((i) => i.name === 'Grace')).toMatchObject({ kind: 'bonus', maxMarks: 2 });
      expect(await countsOf(courseId)).toMatchObject({ sessions: 0, enrollments: 0, marks: 0 });
      const audits = await db.select().from(auditLog).where(eq(auditLog.courseId, courseId));
      expect(audits.map((a) => a.action)).toEqual(['course.create']);
    });

    it('builds simple and blank templates without sharing state with the defaults', () => {
      const simple = snapshotFromTemplate('simple', info);
      expect(simple.components.reduce((sum, c) => sum + c.weight, 0)).toBe(100);
      expect(snapshotFromTemplate('blank', info).components).toEqual([]);
      simple.settings.portal.announcement = 'changed';
      expect(DEFAULT_COURSE_SETTINGS.portal.announcement).toBe('');
      expect(snapshotFromTemplate('simple', info).components).not.toBe(simple.components);
    });
  });

  describe('round trip', () => {
    it('exports and inserts with the same counts and fresh ids, leaving existing students alone', async () => {
      const db = getDb();
      await db.insert(students).values({ id: newId(), studentCode: '24300099', name: 'Email Owner', email: 'taken@example.edu' });
      const existingId = newId();
      await db.insert(students).values({ id: existingId, studentCode: '24300001', name: 'Old Ayesha', email: null, passwordHash: 'scrypt$secret-hash' });

      const first = await insertCourseSnapshot(fullSnapshot(), actor, { includeData: true });
      expect(first.warnings).toHaveLength(1);
      expect(first.warnings[0]).toMatch(/24300002/);
      const [existing] = await db.select().from(students).where(eq(students.id, existingId));
      expect(existing).toMatchObject({ name: 'Old Ayesha', email: null, passwordHash: 'scrypt$secret-hash' });
      const [rafi] = await db.select().from(students).where(eq(students.studentCode, '24300002'));
      expect(rafi?.email).toBeNull();
      expect(rafi?.passwordHash).toBeNull();
      const firstCounts = await countsOf(first.courseId);
      expect(firstCounts).toEqual({ components: 3, items: 6, sessions: 3, enrollments: 3, marks: 4, attendance: 3, adjustments: 2, cases: 1 });

      const exported = await exportCourseSnapshot(first.courseId, { includeData: true });
      const text = JSON.stringify(exported);
      expect(text).not.toContain('secret-hash');
      expect(text).not.toMatch(/passwordHash|password_hash/);
      expect(exported.students.map((s) => s.studentCode)).toEqual(['24300001', '24300002', '24300003']);
      expect(exported.enrollments.find((e) => e.status === 'withdrawn')).toBeDefined();
      expect(exported.integrityCases[0]).toMatchObject({ link: 'https://example.edu/report/1', note: 'Warned in class' });
      const linked = exported.adjustments.find((a) => a.caseKey !== undefined);
      expect(linked?.caseKey).toBe(exported.integrityCases[0]?.key);

      const second = await insertCourseSnapshot(exported, actor, { includeData: true, overrides: { section: '2' } });
      expect(second.warnings).toEqual([]);
      expect(await countsOf(second.courseId)).toEqual(firstCounts);
      expect(await db.select().from(students).where(inArray(students.studentCode, ['24300001', '24300002', '24300003']))).toHaveLength(3);
      const firstIds = new Set(await idsOf(first.courseId));
      const secondIds = await idsOf(second.courseId);
      expect(secondIds.length).toBeGreaterThan(10);
      expect(secondIds.some((id) => firstIds.has(id))).toBe(false);
      const [copy] = await db.select().from(courses).where(eq(courses.id, second.courseId));
      expect(copy?.section).toBe('2');

      // Marks, bonus and the linked penalty land on the right rows.
      const copyAdjustments = await db.select().from(adjustments).where(eq(adjustments.courseId, second.courseId));
      const copyCases = await db.select().from(integrityCases).where(eq(integrityCases.courseId, second.courseId));
      expect(copyCases[0]?.id).toBeDefined();
      expect(copyAdjustments.find((a) => a.integrityCaseId !== null)?.integrityCaseId).toBe(copyCases[0]?.id);
      expect(copyCases[0]?.penaltyComponentId).not.toBeNull();
      const copyEnrollments = await db.select().from(enrollments).where(eq(enrollments.courseId, second.courseId));
      expect(copyEnrollments.find((e) => e.note === 'Private note')).toBeDefined();
    });

    it('exports structure only without data: no roster, notes, links, marks or sessions', async () => {
      const { courseId } = await insertCourseSnapshot(fullSnapshot(), actor, { includeData: true, overrides: { section: '9', code: 'CSE221' } });
      const structure = await exportCourseSnapshot(courseId, { includeData: false });
      expect(structure.students).toEqual([]);
      expect(structure.enrollments).toEqual([]);
      expect(structure.marks).toEqual([]);
      expect(structure.integrityCases).toEqual([]);
      expect(structure.sessions).toEqual([]);
      expect(structure.components).toHaveLength(3);
      const text = JSON.stringify(structure);
      expect(text).not.toContain('example.edu/report');
      expect(text).not.toContain('Private note');
      const withSessions = await exportCourseSnapshot(courseId, { includeData: false, includeSessions: true });
      expect(withSessions.sessions).toHaveLength(3);
      expect(withSessions.attendance).toEqual([]);
    });

    it('throws for a missing course', async () => {
      await expect(exportCourseSnapshot('missing', { includeData: false })).rejects.toThrow('Course not found');
    });
  });

  describe('copy semantics', () => {
    it('unpublishes items, keeps sessions on request and copies no data', async () => {
      const source = fullSnapshot();
      source.items = source.items.map((item) => ({ ...item, published: true }));
      const full = await insertCourseSnapshot(source, actor, { includeData: true, overrides: { code: 'CSE330' } });
      const db = getDb();
      const publishedSource = await db.select().from(items).where(eq(items.courseId, full.courseId));
      expect(publishedSource.every((i) => i.published)).toBe(true);

      const structure = await exportCourseSnapshot(full.courseId, { includeData: false, includeSessions: true });
      const copy = await insertCourseSnapshot(structure, actor, { includeData: false, includeSessions: true, unpublishItems: true });
      const copied = await db.select().from(items).where(eq(items.courseId, copy.courseId));
      expect(copied).toHaveLength(6);
      expect(copied.some((i) => i.published)).toBe(false);
      expect(await countsOf(copy.courseId)).toEqual({ components: 3, items: 6, sessions: 3, enrollments: 0, marks: 0, attendance: 0, adjustments: 0, cases: 0 });

      const noSessions = await insertCourseSnapshot(structure, actor, { includeData: false, includeSessions: false });
      expect((await countsOf(noSessions.courseId)).sessions).toBe(0);
    });

    it('ignores data in the snapshot when includeData is false', async () => {
      const { courseId } = await insertCourseSnapshot(fullSnapshot(), actor, { includeData: false, overrides: { code: 'CSE331' } });
      const counts = await countsOf(courseId);
      expect(counts).toMatchObject({ enrollments: 3, marks: 0, attendance: 0, adjustments: 0, cases: 0, sessions: 0 });
      const rows = await getDb().select().from(enrollments).where(eq(enrollments.courseId, courseId));
      expect(rows.every((e) => e.note === null)).toBe(true);
    });

    it('rejects an invalid snapshot before writing', async () => {
      const broken = fullSnapshot();
      broken.marks.push({ itemKey: 'missing', enrollmentKey: 'e1', score: 1 });
      const before = (await getDb().select().from(courses)).length;
      await expect(insertCourseSnapshot(broken, actor, { includeData: true })).rejects.toBeInstanceOf(SnapshotValidationError);
      expect((await getDb().select().from(courses)).length).toBe(before);
    });

    it('applies overrides and normalizes code and semester', async () => {
      const { courseId } = await insertCourseSnapshot(snapshotFromTemplate('blank', info), actor, {
        includeData: false,
        overrides: { code: 'cse 470', semester: 'spring 27', title: 'Software Engineering', facultyName: 'Dr Other', department: 'CS' },
      });
      const [course] = await getDb().select().from(courses).where(eq(courses.id, courseId));
      expect(course).toMatchObject({ code: 'CSE470', semester: 'Spring 2027', title: 'Software Engineering', facultyName: 'Dr Other', department: 'CS' });
    });
  });

  describe('large snapshots', () => {
    function bigSnapshot(code: string): CourseSnapshot {
      const studentCount = 1256;
      const itemCount = 100;
      const base = snapshotFromTemplate('blank', { ...info, code });
      const studentsList = Array.from({ length: studentCount }, (_, i) => ({
        key: `s${i}`,
        studentCode: `${code}-${String(i).padStart(5, '0')}`,
        name: `Bulk Student ${i}`,
        email: null,
      }));
      return {
        ...base,
        components: [{ key: 'c', name: 'Quiz', weight: 100, aggregation: 'sum', bestN: null, capAtWeight: true, decimals: null, position: 0 }],
        items: Array.from({ length: itemCount }, (_, i) => ({
          key: `i${i}`, componentKey: 'c', name: `Q${i}`, maxMarks: 10, kind: 'regular' as const, coTag: null, date: null, published: false, position: i,
        })),
        students: studentsList,
        enrollments: studentsList.map((s, i) => ({ key: `e${i}`, studentKey: s.key, serial: i + 1, status: 'active' as const, specialGrade: null, note: null })),
        marks: studentsList.flatMap((_, s) => Array.from({ length: itemCount }, (_unused, i) => ({ itemKey: `i${i}`, enrollmentKey: `e${s}`, score: (s + i) % 11 }))),
      };
    }

    it('splits into several batches when one would exceed 250 statements', async () => {
      const { courseId } = await insertCourseSnapshot(bigSnapshot('BIGA'), actor, { includeData: true });
      expect(vi.mocked(runBatch).mock.calls.length).toBeGreaterThan(1);
      for (const call of vi.mocked(runBatch).mock.calls) expect(call[1].length).toBeLessThanOrEqual(250);
      expect(await countsOf(courseId)).toMatchObject({ enrollments: 1256, marks: 125_600 });
      const audits = await getDb().select().from(auditLog).where(eq(auditLog.courseId, courseId));
      expect(audits).toHaveLength(1);
    }, 60_000);

    it('deletes the new course when a later batch fails', async () => {
      const impl = vi.mocked(runBatch).getMockImplementation();
      let calls = 0;
      vi.mocked(runBatch).mockImplementation(async (db, stmts) => {
        calls += 1;
        if (calls === 2) throw new Error('simulated failure');
        if (impl) await impl(db, stmts);
      });
      try {
        await expect(insertCourseSnapshot(bigSnapshot('BIGB'), actor, { includeData: true })).rejects.toThrow('simulated failure');
      } finally {
        vi.mocked(runBatch).mockImplementation(impl ?? (async () => undefined));
      }
      const db = getDb();
      expect(await db.select().from(courses).where(eq(courses.code, 'BIGB'))).toEqual([]);
      const live = await db.select({ id: courses.id }).from(courses);
      const liveIds = new Set(live.map((c) => c.id));
      const strayItems = await db.select({ courseId: items.courseId }).from(items);
      expect(strayItems.every((i) => liveIds.has(i.courseId))).toBe(true);
      const strayEnrollments = await db.select({ courseId: enrollments.courseId }).from(enrollments);
      expect(strayEnrollments.every((e) => liveIds.has(e.courseId))).toBe(true);
      const strayMarks = await db
        .select({ courseId: items.courseId })
        .from(marks)
        .innerJoin(items, eq(items.id, marks.itemId));
      expect(strayMarks.every((m) => liveIds.has(m.courseId))).toBe(true);
    }, 60_000);
  });
});
