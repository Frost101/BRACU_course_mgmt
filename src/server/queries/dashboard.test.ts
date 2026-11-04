import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { assign, pointAppAtDb, restoreApp, snapshotEnv, addCourse, addStaff } from '@/lib/auth/test-kit';
import { auditLog, appSettings, courses } from '@/lib/db/schema';
import { newId } from '@/lib/ids';
import { createTestDb, type TestDb } from '@/test/db';
import { insertCourseSnapshot, snapshotFromTemplate } from '@/server/services/course-snapshot';
import { loadDashboard, loadRecentActivity } from './dashboard';

const ENV_NAMES = ['DATABASE_URL', 'TURSO_DATABASE_URL'];

describe('dashboard queries', () => {
  let testDb: TestDb;
  const previous = snapshotEnv(ENV_NAMES);
  let courseId: string;

  beforeAll(async () => {
    testDb = await createTestDb();
    pointAppAtDb(testDb.url);
    const base = snapshotFromTemplate('simple', { code: 'CSE220', title: 'Data Structures', section: '1', semester: 'Fall 2026', department: 'CSE', facultyName: 'Dr Test' });
    base.items = base.items.map((item) => ({ ...item, published: item.key === 'quiz-1' }));
    base.sessions = [
      { key: 'x1', date: '2026-09-01', label: 'Lec-1', topic: null, counts: true, position: 0 },
      { key: 'x2', date: '2026-09-03', label: 'Lec-2', topic: null, counts: true, position: 1 },
    ];
    base.students = [
      { key: 's1', studentCode: '24600001', name: 'Arif Hossain', email: null },
      { key: 's2', studentCode: '24600002', name: 'Bushra Akter', email: null },
    ];
    base.enrollments = [
      { key: 'e1', studentKey: 's1', serial: 1, status: 'active', specialGrade: null, note: null },
      { key: 'e2', studentKey: 's2', serial: 2, status: 'active', specialGrade: null, note: null },
    ];
    base.attendance = [
      { sessionKey: 'x1', enrollmentKey: 'e1', statusKey: 'P' },
      { sessionKey: 'x1', enrollmentKey: 'e2', statusKey: 'A' },
    ];
    ({ courseId } = await insertCourseSnapshot(base, { staffId: null }, { includeData: true }));
    await addCourse(testDb.db, { code: 'CSE101', archived: true, semester: 'Fall 2025' });
    await addCourse(testDb.db, { code: 'CSE999' });
  });
  beforeEach(() => pointAppAtDb(testDb.url));
  afterEach(() => restoreApp(previous));
  afterAll(async () => {
    await testDb.cleanup();
  });

  it('gives the owner every current course with stats, and archived ones as a plain list', async () => {
    const owner = await addStaff(testDb.db, { role: 'owner' });
    const data = await loadDashboard(owner);
    expect(data.current.map((c) => c.code).sort()).toEqual(['CSE220', 'CSE999']);
    expect(data.past.map((c) => c.code)).toEqual(['CSE101']);
    const card = data.current.find((c) => c.id === courseId);
    expect(card).toMatchObject({ canAttendance: true, canMarks: true });
    expect(card?.stats).toMatchObject({ activeStudents: 2, heldClasses: 1, plannedClasses: 2, publishedItems: 1, averageAttendance: 50 });
    expect(data.backupText).toBe('No backup yet');
    expect(data.hasBackup).toBe(false);
  });

  it('reads the last backup time for the owner only', async () => {
    await testDb.db.insert(appSettings).values({ key: 'last_backup_at', value: Date.now() - 3 * 86_400_000, updatedAt: new Date() });
    const owner = await addStaff(testDb.db, { role: 'owner' });
    const assistant = await addStaff(testDb.db, { role: 'assistant' });
    expect((await loadDashboard(owner)).backupText).toBe('Last backup: 3 days ago');
    expect((await loadDashboard(assistant)).backupText).toBeNull();
    await testDb.db.delete(appSettings).where(eq(appSettings.key, 'last_backup_at'));
  });

  it('limits an assistant to assigned courses and their flags', async () => {
    const assistant = await addStaff(testDb.db, { role: 'assistant' });
    await assign(testDb.db, courseId, assistant.id, { attendance: true });
    const data = await loadDashboard(assistant);
    expect(data.current.map((c) => c.id)).toEqual([courseId]);
    expect(data.current[0]).toMatchObject({ canAttendance: true, canMarks: false });
    expect(data.past).toEqual([]);
  });

  it('returns the latest audit rows of one course, newest first, with the actor name', async () => {
    const owner = await addStaff(testDb.db, { role: 'owner', name: 'Dr Owner' });
    const other = (await testDb.db.select().from(courses).where(eq(courses.code, 'CSE999')))[0];
    for (let i = 0; i < 10; i += 1) {
      await testDb.db.insert(auditLog).values({ id: newId(), courseId, actorType: 'staff', actorId: owner.id, action: 'marks.save', summary: `batch ${i}`, createdAt: new Date(2_000_000_000_000 + i * 1000) });
    }
    await testDb.db.insert(auditLog).values({ id: newId(), courseId: other?.id ?? null, actorType: 'system', actorId: null, action: 'x', summary: 'elsewhere', createdAt: new Date(2_100_000_000_000) });
    const rows = await loadRecentActivity(courseId, 8);
    expect(rows).toHaveLength(8);
    expect(rows[0]).toMatchObject({ summary: 'batch 9', actorName: 'Dr Owner', createdAt: 2_000_000_009_000 });
    expect(rows.every((r) => r.summary !== 'elsewhere')).toBe(true);
  });
});
