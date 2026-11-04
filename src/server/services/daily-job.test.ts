import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addStaff, pointAppAtDb, restoreApp, snapshotEnv } from '@/lib/auth/test-kit';
import { appSettings, authSessions, passwordResets, rateLimits } from '@/lib/db/schema';
import { newId } from '@/lib/ids';
import { createTestDb, type TestDb } from '@/test/db';
import { LAST_CRON_KEY } from './backup';
import { isBackupDay, runCleanup, runDailyJob, verifyBearer } from './daily-job';

const NOW = Date.UTC(2026, 10, 4, 12, 0, 0);
const HOUR = 60 * 60 * 1000;

describe('daily job', () => {
  let testDb: TestDb;
  const previous = snapshotEnv(['DATABASE_URL', 'TURSO_DATABASE_URL', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'APP_TIMEZONE']);

  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => {
    await testDb.cleanup();
  });
  beforeEach(async () => {
    await testDb.db.delete(authSessions);
    await testDb.db.delete(passwordResets);
    await testDb.db.delete(rateLimits);
    await testDb.db.delete(appSettings);
  });
  afterEach(() => restoreApp(previous));

  it('removes expired sessions, used or expired resets and old rate limits only', async () => {
    const { db } = testDb;
    const session = (id: string, expiresAt: number) =>
      ({ id, userType: 'student', userId: 'u1', expiresAt: new Date(expiresAt), createdAt: new Date(NOW - HOUR), lastSeenAt: new Date(NOW - HOUR) }) as const;
    await db.insert(authSessions).values([session('live', NOW + HOUR), session('dead', NOW - HOUR)]);

    const reset = (token: string, expiresAt: number, usedAt: number | null) =>
      ({ id: newId(), userType: 'student', userId: 'u1', tokenHash: token, expiresAt: new Date(expiresAt), usedAt: usedAt === null ? null : new Date(usedAt), createdAt: new Date(NOW - 2 * HOUR) }) as const;
    await db.insert(passwordResets).values([
      reset('fresh', NOW + HOUR, null),
      reset('expired', NOW - HOUR, null),
      reset('used', NOW + HOUR, NOW - HOUR),
    ]);

    await db.insert(rateLimits).values([
      { key: 'recent', count: 1, windowStart: NOW - 23 * HOUR },
      { key: 'old', count: 4, windowStart: NOW - 25 * HOUR },
    ]);

    const counts = await runCleanup(db, NOW);
    expect(counts).toEqual({ sessions: 1, resets: 2, rateLimits: 1 });
    expect((await db.select({ id: authSessions.id }).from(authSessions)).map((r) => r.id)).toEqual(['live']);
    expect((await db.select({ t: passwordResets.tokenHash }).from(passwordResets)).map((r) => r.t)).toEqual(['fresh']);
    expect((await db.select({ k: rateLimits.key }).from(rateLimits)).map((r) => r.k)).toEqual(['recent']);

    expect(await runCleanup(db, NOW)).toEqual({ sessions: 0, resets: 0, rateLimits: 0 });
  });

  it('checks the bearer secret exactly', () => {
    expect(verifyBearer('Bearer s3cret', 's3cret')).toBe(true);
    expect(verifyBearer('Bearer s3cret ', 's3cret')).toBe(false);
    expect(verifyBearer('s3cret', 's3cret')).toBe(false);
    expect(verifyBearer('Bearer other', 's3cret')).toBe(false);
    expect(verifyBearer(null, 's3cret')).toBe(false);
  });

  it('finds Sundays in the given time zone', () => {
    // Sunday 2026-11-08 at 20:00 UTC is already Monday in Dhaka.
    const sundayLateUtc = Date.UTC(2026, 10, 8, 20, 0, 0);
    expect(isBackupDay(sundayLateUtc, 'UTC')).toBe(true);
    expect(isBackupDay(sundayLateUtc, 'Asia/Dhaka')).toBe(false);
    expect(isBackupDay(NOW, 'UTC')).toBe(false);
  });

  it('records last_cron_at, cleans up and skips the backup when email is not set up', async () => {
    pointAppAtDb(testDb.url);
    delete process.env.SMTP_HOST;
    await addStaff(testDb.db, { role: 'owner' });
    const sunday = Date.UTC(2026, 10, 8, 6, 0, 0);
    const result = await runDailyJob(sunday);
    expect(result).toMatchObject({ backupDay: true, backupSent: 0, backupSkipped: 'Email is not set up.' });
    const [row] = await testDb.db.select().from(appSettings).where(eq(appSettings.key, LAST_CRON_KEY));
    expect(row?.value).toBe(sunday);
    const weekday = await runDailyJob(NOW);
    expect(weekday).toMatchObject({ backupDay: false, backupSkipped: null });
  });
});
