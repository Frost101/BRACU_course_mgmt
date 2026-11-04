import { gunzipSync, strFromU8 } from 'fflate';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { addCourse, pointAppAtDb, restoreApp, snapshotEnv } from '@/lib/auth/test-kit';
import { appSettings } from '@/lib/db/schema';
import { courseSnapshotSchema, fullBackupSchema, type CourseSnapshot } from '@/lib/snapshot';
import { createTestDb, type TestDb } from '@/test/db';
import {
  backupCounts,
  buildFullBackup,
  exportAllCourses,
  exportCourseBackup,
  fullBackupFilename,
  gzipJson,
  LAST_BACKUP_KEY,
  readNumberSetting,
  recordBackup,
  setAppSetting,
} from './backup';

function gunzipJson(bytes: Uint8Array): unknown {
  return JSON.parse(strFromU8(gunzipSync(bytes)));
}

describe('backup helpers', () => {
  let testDb: TestDb;
  const previous = snapshotEnv(['DATABASE_URL', 'TURSO_DATABASE_URL']);

  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => {
    await testDb.cleanup();
  });
  afterEach(() => restoreApp(previous));

  it('names the full backup file by date', () => {
    expect(fullBackupFilename('2026-11-04')).toBe('course-portal-backup-2026-11-04.json.gz');
  });

  it('gzips JSON so it reads back unchanged', () => {
    const value = { a: 1, text: 'Ayesha Rahman', list: [1, 2, 3] };
    expect(gunzipJson(gzipJson(value))).toEqual(value);
  });

  it('builds a course backup and a full backup that pass the restore schemas', async () => {
    pointAppAtDb(testDb.url);
    const first = await addCourse(testDb.db, { code: 'CSE111' });
    await addCourse(testDb.db, { code: 'CSE222' });

    const one = await exportCourseBackup(first.id);
    expect(one.kind).toBe('course');
    expect(courseSnapshotSchema.safeParse(gunzipJson(gzipJson(one))).success).toBe(true);

    const all = await exportAllCourses();
    expect(all.map((c) => c.course.code).sort()).toEqual(['CSE111', 'CSE222']);
    const full = buildFullBackup(all, 1_700_000_000_000);
    expect(full).toMatchObject({ version: 1, kind: 'full', exportedAt: 1_700_000_000_000 });
    const parsed = fullBackupSchema.safeParse(gunzipJson(gzipJson(full)));
    expect(parsed.success).toBe(true);
    expect(JSON.stringify(full)).not.toMatch(/password|hash/i);
  });

  it('counts rows across courses', () => {
    const snapshot = (students: number, marks: number, attendance: number) =>
      ({ students: Array(students).fill(null), marks: Array(marks).fill(null), attendance: Array(attendance).fill(null) }) as unknown as CourseSnapshot;
    expect(backupCounts([snapshot(2, 5, 7), snapshot(1, 0, 3)])).toEqual({ courses: 2, students: 3, marks: 5, attendance: 10 });
  });

  it('keeps last_backup_at as a number and overwrites it', async () => {
    pointAppAtDb(testDb.url);
    await setAppSetting(LAST_BACKUP_KEY, 1000);
    expect(await readNumberSetting(LAST_BACKUP_KEY)).toBe(1000);
    await recordBackup({ courseId: null, actor: { type: 'system', id: null }, action: 'backup.test', counts: { courses: 0, students: 0, marks: 0, attendance: 0 }, bytes: 10 });
    const stored = await readNumberSetting(LAST_BACKUP_KEY);
    expect(stored).toBeGreaterThan(1000);
    const [row] = await testDb.db.select().from(appSettings);
    expect(typeof row?.value).toBe('number');
  });
});
