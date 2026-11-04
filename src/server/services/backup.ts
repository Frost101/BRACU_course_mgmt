import 'server-only';
import { eq } from 'drizzle-orm';
import { gzipSync, strToU8 } from 'fflate';
import { audit } from '@/lib/audit';
import { todayISO } from '@/lib/dates';
import { getDb, type Db } from '@/lib/db';
import { appSettings, courses } from '@/lib/db/schema';
import { getEnv } from '@/lib/env';
import type { CourseSnapshot, FullBackup } from '@/lib/snapshot';
import { exportCourseSnapshot } from './course-snapshot';

export const LAST_BACKUP_KEY = 'last_backup_at';
export const LAST_CRON_KEY = 'last_cron_at';

export type BackupCounts = { students: number; marks: number; attendance: number; courses: number };

/** JSON text, then gzip. */
export function gzipJson(value: unknown): Uint8Array {
  return gzipSync(strToU8(JSON.stringify(value)), { level: 6 });
}

export function buildFullBackup(snapshots: readonly CourseSnapshot[], exportedAt: number): FullBackup {
  return { version: 1, kind: 'full', exportedAt, courses: [...snapshots] };
}

/** `course-portal-backup-2026-11-04.json.gz` from a calendar date. */
export function fullBackupFilename(isoDate: string): string {
  return `course-portal-backup-${isoDate}.json.gz`;
}

export function backupCounts(snapshots: readonly CourseSnapshot[]): BackupCounts {
  return {
    courses: snapshots.length,
    students: snapshots.reduce((sum, s) => sum + s.students.length, 0),
    marks: snapshots.reduce((sum, s) => sum + s.marks.length, 0),
    attendance: snapshots.reduce((sum, s) => sum + s.attendance.length, 0),
  };
}

export async function exportCourseBackup(courseId: string): Promise<CourseSnapshot> {
  return exportCourseSnapshot(courseId, { includeData: true, includeSessions: true });
}

export async function exportAllCourses(db: Db = getDb()): Promise<CourseSnapshot[]> {
  const rows = await db.select({ id: courses.id }).from(courses).orderBy(courses.createdAt, courses.id);
  const snapshots: CourseSnapshot[] = [];
  for (const row of rows) snapshots.push(await exportCourseBackup(row.id));
  return snapshots;
}

/** Today's date in the app time zone, for file names. */
export function todayForFilename(now: number = Date.now()): string {
  return todayISO(getEnv().timezone, now);
}

export async function setAppSetting(key: string, value: unknown, db: Db = getDb(), now: number = Date.now()): Promise<void> {
  const updatedAt = new Date(now);
  await db
    .insert(appSettings)
    .values({ key, value, updatedAt })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt } });
}

/** A numeric setting such as a timestamp. Anything else reads as null. */
export async function readNumberSetting(key: string, db: Db = getDb()): Promise<number | null> {
  const row = (await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, key)).limit(1))[0];
  return row !== undefined && typeof row.value === 'number' && Number.isFinite(row.value) ? row.value : null;
}

/** Audit row plus last_backup_at. Counts only, never data. */
export async function recordBackup(entry: {
  courseId: string | null;
  actor: { type: 'staff' | 'system'; id: string | null };
  action: string;
  counts: BackupCounts;
  bytes: number;
}): Promise<void> {
  await audit({
    courseId: entry.courseId,
    actorType: entry.actor.type,
    actorId: entry.actor.id,
    action: entry.action,
    summary: JSON.stringify({ ...entry.counts, bytes: entry.bytes }),
  });
  try {
    await setAppSetting(LAST_BACKUP_KEY, Date.now());
  } catch (error) {
    console.error('Could not save last_backup_at', error);
  }
}
