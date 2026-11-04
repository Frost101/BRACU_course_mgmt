import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDbCache } from '@/lib/db';
import { rateLimits } from '@/lib/db/schema';
import { resetEnvCache } from '@/lib/env';
import { createTestDb, type TestDb } from '@/test/db';
import { clearRateLimit, clientIp, decrementRateLimit, rateLimit, rateLimitAt } from './rate-limit';

const headerValues = vi.hoisted(() => ({ forwarded: null as string | null }));

vi.mock('next/headers', () => ({
  headers: async () => ({ get: (name: string) => (name === 'x-forwarded-for' ? headerValues.forwarded : null) }),
  cookies: async () => ({ get: () => undefined, set: () => undefined, delete: () => undefined }),
}));

describe('rate limiting', () => {
  let testDb: TestDb;

  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => {
    await testDb.cleanup();
  });
  beforeEach(async () => {
    await testDb.db.delete(rateLimits);
    headerValues.forwarded = null;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    resetDbCache();
    resetEnvCache();
  });

  it('12 parallel calls get counts 1 to 12 and only the first 10 are allowed', async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => rateLimitAt(testDb.db, 'k:parallel', 10, 60_000, 1_000_000)));
    expect(results.map((r) => r.count).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(results.filter((r) => r.allowed)).toHaveLength(10);
    const blocked = results.filter((r) => !r.allowed);
    expect(blocked).toHaveLength(2);
    for (const r of blocked) expect(r.retryAfterMs).toBe(60_000);
  });

  it('reports the time left in the window and resets when it ends', async () => {
    const start = 5_000_000;
    await rateLimitAt(testDb.db, 'k:window', 1, 60_000, start);
    const second = await rateLimitAt(testDb.db, 'k:window', 1, 60_000, start + 10_000);
    expect(second).toEqual({ allowed: false, count: 2, retryAfterMs: 50_000 });
    const after = await rateLimitAt(testDb.db, 'k:window', 1, 60_000, start + 60_000);
    expect(after).toEqual({ allowed: true, count: 1, retryAfterMs: 0 });
    const next = await rateLimitAt(testDb.db, 'k:window', 1, 60_000, start + 61_000);
    expect(next.count).toBe(2);
    expect(next.retryAfterMs).toBe(59_000);
  });

  it('keeps keys apart', async () => {
    await rateLimitAt(testDb.db, 'k:a', 5, 60_000, 1_000);
    const b = await rateLimitAt(testDb.db, 'k:b', 5, 60_000, 1_000);
    expect(b.count).toBe(1);
  });

  it('rateLimit, decrementRateLimit and clearRateLimit work through getDb', async () => {
    vi.stubEnv('DATABASE_URL', testDb.url);
    resetEnvCache();
    resetDbCache();
    expect((await rateLimit('k:real', 3, 60_000)).count).toBe(1);
    expect((await rateLimit('k:real', 3, 60_000)).count).toBe(2);
    await decrementRateLimit('k:real');
    expect((await rateLimit('k:real', 3, 60_000)).count).toBe(2);
    await clearRateLimit('k:real');
    expect((await rateLimit('k:real', 3, 60_000)).count).toBe(1);
  });

  it('decrement never goes below zero', async () => {
    vi.stubEnv('DATABASE_URL', testDb.url);
    resetEnvCache();
    resetDbCache();
    await rateLimit('k:floor', 3, 60_000);
    await decrementRateLimit('k:floor');
    await decrementRateLimit('k:floor');
    await decrementRateLimit('k:floor');
    const rows = await testDb.db.select().from(rateLimits);
    expect(rows.find((r) => r.key === 'k:floor')?.count).toBe(0);
    await expect(decrementRateLimit('k:missing')).resolves.toBeUndefined();
  });

  it('clientIp reads the first x-forwarded-for value only on Vercel', async () => {
    headerValues.forwarded = '203.0.113.9, 10.0.0.1';
    vi.stubEnv('VERCEL', '');
    resetEnvCache();
    expect(await clientIp()).toBeNull();
    vi.stubEnv('VERCEL', '1');
    resetEnvCache();
    expect(await clientIp()).toBe('203.0.113.9');
    headerValues.forwarded = null;
    expect(await clientIp()).toBeNull();
  });
});
