import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb, resetDbCache } from '@/lib/db';
import { attendance, classSessions, courses, enrollments, students } from '@/lib/db/schema';
import { resetEnvCache } from '@/lib/env';
import { newId } from '@/lib/ids';
import { DEFAULT_COURSE_SETTINGS, parseCourseSettings } from '@/lib/settings/course-settings';
import { createTestDb, type TestDb } from '@/test/db';
import { remapAttendanceStatus, saveCourseSettingsSection } from './course-settings';

describe('course settings service', () => {
  let testDb: TestDb;
  const previous = { database: process.env.DATABASE_URL, turso: process.env.TURSO_DATABASE_URL };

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
    if (previous.database === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous.database;
    if (previous.turso !== undefined) process.env.TURSO_DATABASE_URL = previous.turso;
    resetEnvCache();
  });
  afterAll(async () => {
    await testDb.cleanup();
  });

  async function makeCourse(label: string): Promise<string> {
    const id = newId();
    await getDb()
      .insert(courses)
      .values({ id, code: label, title: label, section: '1', semester: 'Fall 2026', department: 'CSE', facultyName: 'Dr Test', settings: DEFAULT_COURSE_SETTINGS });
    return id;
  }

  async function settingsOf(courseId: string) {
    const [row] = await getDb().select({ settings: courses.settings, updatedAt: courses.updatedAt }).from(courses).where(eq(courses.id, courseId));
    if (!row) throw new Error('missing course');
    return { raw: row.settings, parsed: parseCourseSettings(row.settings), updatedAt: row.updatedAt };
  }

  it('saves one section and leaves the others untouched', async () => {
    const id = await makeCourse('SET1');
    const before = await settingsOf(id);
    const portal = { ...DEFAULT_COURSE_SETTINGS.portal, showGrade: true, announcement: 'Midterm on Sunday' };
    const result = await saveCourseSettingsSection(id, 'portal', portal);
    expect(result).toEqual({ ok: true, data: null });
    const after = await settingsOf(id);
    expect(after.parsed.portal).toEqual(portal);
    expect(after.parsed.attendance).toEqual(DEFAULT_COURSE_SETTINGS.attendance);
    expect(after.parsed.grading).toEqual(DEFAULT_COURSE_SETTINGS.grading);
    expect(after.updatedAt.getTime()).toBeGreaterThanOrEqual(before.updatedAt.getTime());
  });

  it('saves attendance and grading sections independently', async () => {
    const id = await makeCourse('SET2');
    const attendanceSection = { ...DEFAULT_COURSE_SETTINGS.attendance, threshold: 60, plannedClasses: 24 };
    expect((await saveCourseSettingsSection(id, 'attendance', attendanceSection)).ok).toBe(true);
    const grading = { ...DEFAULT_COURSE_SETTINGS.grading, capTotal: false };
    expect((await saveCourseSettingsSection(id, 'grading', grading)).ok).toBe(true);
    const { parsed } = await settingsOf(id);
    expect(parsed.attendance.threshold).toBe(60);
    expect(parsed.attendance.plannedClasses).toBe(24);
    expect(parsed.grading.capTotal).toBe(false);
    expect(parsed.portal).toEqual(DEFAULT_COURSE_SETTINGS.portal);
  });

  it('refuses invalid values and writes nothing', async () => {
    const id = await makeCourse('SET3');
    const before = await settingsOf(id);
    const duplicate = {
      ...DEFAULT_COURSE_SETTINGS.attendance,
      statuses: [DEFAULT_COURSE_SETTINGS.attendance.statuses[0], DEFAULT_COURSE_SETTINGS.attendance.statuses[0]],
    };
    const bad = await saveCourseSettingsSection(id, 'attendance', duplicate);
    expect(bad.ok).toBe(false);
    const wrongType = await saveCourseSettingsSection(id, 'portal', { visible: 'yes' });
    expect(wrongType.ok).toBe(false);
    if (!wrongType.ok) expect(wrongType.fieldErrors?.visible).toBeDefined();
    const missingKey = await saveCourseSettingsSection(id, 'attendance', { ...DEFAULT_COURSE_SETTINGS.attendance, presentKey: 'ZZ' });
    expect(missingKey.ok).toBe(false);
    expect((await settingsOf(id)).raw).toEqual(before.raw);
  });

  it('reports a missing course', async () => {
    const result = await saveCourseSettingsSection('nope', 'portal', DEFAULT_COURSE_SETTINGS.portal);
    expect(result).toEqual({ ok: false, error: 'Course not found.' });
  });

  it('remaps attendance status keys within one course only', async () => {
    const db = getDb();
    const mine = await makeCourse('MAP1');
    const other = await makeCourse('MAP2');
    const sessionOf = async (courseId: string) => {
      const id = newId();
      await db.insert(classSessions).values({ id, courseId, date: '2026-09-06', label: 'Lec-1', position: 0 });
      return id;
    };
    const enrollmentOf = async (courseId: string, code: string) => {
      const studentId = newId();
      const id = newId();
      await db.insert(students).values({ id: studentId, studentCode: code, name: `Student ${code}` });
      await db.insert(enrollments).values({ id, courseId, studentId });
      return id;
    };
    const [s1, s2] = [await sessionOf(mine), await sessionOf(other)];
    const [e1, e2, e3] = [await enrollmentOf(mine, 'MAP-1'), await enrollmentOf(mine, 'MAP-2'), await enrollmentOf(other, 'MAP-3')];
    await db.insert(attendance).values([
      { sessionId: s1, enrollmentId: e1, statusKey: 'L' },
      { sessionId: s1, enrollmentId: e2, statusKey: 'P' },
      { sessionId: s2, enrollmentId: e3, statusKey: 'L' },
    ]);
    expect(await remapAttendanceStatus(mine, 'L', 'P')).toBe(1);
    expect(await remapAttendanceStatus(mine, 'L', 'P')).toBe(0);
    expect(await remapAttendanceStatus(mine, 'P', 'P')).toBe(0);
    const rows = await db.select().from(attendance);
    const keyOf = (enrollmentId: string) => rows.find((r) => r.enrollmentId === enrollmentId)?.statusKey;
    expect(keyOf(e1)).toBe('P');
    expect(keyOf(e2)).toBe('P');
    expect(keyOf(e3)).toBe('L');
  });
});
