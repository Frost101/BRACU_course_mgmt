import 'server-only';
import { createHash, timingSafeEqual } from 'node:crypto';
import { and, eq, isNotNull, lt, or } from 'drizzle-orm';
import { audit } from '@/lib/audit';
import { todayISO, weekdayOf } from '@/lib/dates';
import { getDb, type Db } from '@/lib/db';
import { authSessions, passwordResets, rateLimits, staff } from '@/lib/db/schema';
import { backup as backupTemplate } from '@/lib/email/templates';
import { isEmailConfigured, sendMany, type OutgoingMessage } from '@/lib/email/mailer';
import { getEnv } from '@/lib/env';
import {
  backupCounts,
  buildFullBackup,
  exportAllCourses,
  fullBackupFilename,
  gzipJson,
  LAST_BACKUP_KEY,
  LAST_CRON_KEY,
  setAppSetting,
} from './backup';
import { loadBranding } from './email-templates';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Most mail servers refuse attachments above about 25 MB. */
export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

export type CleanupCounts = { sessions: number; resets: number; rateLimits: number };

export type DailyResult = CleanupCounts & {
  backupDay: boolean;
  backupSent: number;
  backupFailed: number;
  backupSkipped: string | null;
};

/** True when the header is exactly `Bearer <secret>`. Compares digests so the length does not leak. */
export function verifyBearer(header: string | null, secret: string): boolean {
  if (header === null) return false;
  const digest = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}

/** Weekly backups go out on Sundays in the app time zone. */
export function isBackupDay(now: number, timeZone: string): boolean {
  return weekdayOf(todayISO(timeZone, now)) === 0;
}

/** Removes expired sessions, used or expired reset tokens and rate limit rows older than a day. */
export async function runCleanup(db: Db, now: number): Promise<CleanupCounts> {
  const at = new Date(now);
  const sessions = await db.delete(authSessions).where(lt(authSessions.expiresAt, at));
  const resets = await db
    .delete(passwordResets)
    .where(or(isNotNull(passwordResets.usedAt), lt(passwordResets.expiresAt, at)));
  const limits = await db.delete(rateLimits).where(lt(rateLimits.windowStart, now - DAY_MS));
  return { sessions: sessions.rowsAffected, resets: resets.rowsAffected, rateLimits: limits.rowsAffected };
}

async function sendWeeklyBackup(now: number): Promise<Pick<DailyResult, 'backupSent' | 'backupFailed' | 'backupSkipped'>> {
  const db = getDb();
  const owners = await db
    .select({ id: staff.id, name: staff.name, email: staff.email })
    .from(staff)
    .where(and(eq(staff.role, 'owner'), eq(staff.active, true)));
  if (owners.length === 0) return { backupSent: 0, backupFailed: 0, backupSkipped: 'No active owner.' };

  const snapshots = await exportAllCourses(db);
  const file = gzipJson(buildFullBackup(snapshots, now));
  if (file.byteLength > MAX_ATTACHMENT_BYTES) {
    return { backupSent: 0, backupFailed: 0, backupSkipped: 'The backup is too large to email. Download it from Settings.' };
  }

  const date = todayISO(getEnv().timezone, now);
  const filename = fullBackupFilename(date);
  const content = backupTemplate({ branding: await loadBranding(), date, filename });
  const messages: OutgoingMessage[] = owners.map((owner) => ({
    to: owner.email,
    ...content,
    attachments: [{ filename, content: file, contentType: 'application/gzip' }],
  }));
  const results = await sendMany(messages, { courseId: null, kind: 'backup' });
  const sent = results.filter((r) => r.ok).length;
  if (sent > 0) await setAppSetting(LAST_BACKUP_KEY, now, db, now);
  await audit({
    courseId: null,
    actorType: 'system',
    actorId: null,
    action: 'backup.weekly',
    summary: JSON.stringify({ ...backupCounts(snapshots), bytes: file.byteLength, sent, failed: results.length - sent }),
  });
  return { backupSent: sent, backupFailed: results.length - sent, backupSkipped: null };
}

/**
 * The daily job: keep the database awake, clean old rows and, on Sundays when email is set up,
 * email every active owner a full backup. A failed backup never blocks the cleanup.
 */
export async function runDailyJob(now: number = Date.now()): Promise<DailyResult> {
  const db = getDb();
  await setAppSetting(LAST_CRON_KEY, now, db, now);
  const cleanup = await runCleanup(db, now);

  const backupDay = isBackupDay(now, getEnv().timezone);
  let backup: Pick<DailyResult, 'backupSent' | 'backupFailed' | 'backupSkipped'> = {
    backupSent: 0,
    backupFailed: 0,
    backupSkipped: backupDay ? 'Email is not set up.' : null,
  };
  if (backupDay && isEmailConfigured()) {
    try {
      backup = await sendWeeklyBackup(now);
    } catch (error) {
      console.error('Weekly backup failed', error);
      backup = { backupSent: 0, backupFailed: 0, backupSkipped: 'The weekly backup failed.' };
    }
  }
  return { ...cleanup, backupDay, ...backup };
}
