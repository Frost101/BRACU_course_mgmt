import 'server-only';
import { sql } from 'drizzle-orm';
import { headers } from 'next/headers';
import { getDb, type Db } from '@/lib/db';
import { getEnv } from '@/lib/env';

export type RateLimitResult = { allowed: boolean; count: number; retryAfterMs: number };

type CountRow = { count: number; window_start: number };

/**
 * One atomic statement: insert the first hit, or add one, or start a new window when the old one
 * has ended. The row it returns is the state after this hit, so concurrent callers get distinct counts.
 * Takes db and now so it can be tested without a request.
 */
export async function rateLimitAt(db: Db, key: string, limit: number, windowMs: number, now: number): Promise<RateLimitResult> {
  const windowEdge = now - windowMs;
  const rows = await db.all<CountRow>(sql`
    INSERT INTO rate_limits(key, count, window_start) VALUES (${key}, 1, ${now})
    ON CONFLICT(key) DO UPDATE SET
      count = CASE WHEN window_start <= ${windowEdge} THEN 1 ELSE count + 1 END,
      window_start = CASE WHEN window_start <= ${windowEdge} THEN excluded.window_start ELSE window_start END
    RETURNING count, window_start
  `);
  const row = rows[0];
  const count = Number(row?.count ?? 1);
  const windowStart = Number(row?.window_start ?? now);
  const allowed = count <= limit;
  return { allowed, count, retryAfterMs: allowed ? 0 : Math.max(0, windowStart + windowMs - now) };
}

/** Counts one hit on `key`. `allowed` is false once the count passes `limit` inside the window. */
export function rateLimit(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  return rateLimitAt(getDb(), key, limit, windowMs, Date.now());
}

export async function clearRateLimit(key: string): Promise<void> {
  await getDb().run(sql`DELETE FROM rate_limits WHERE key = ${key}`);
}

/** Gives one hit back (for example the IP key after a successful sign in). Never goes below 0. */
export async function decrementRateLimit(key: string): Promise<void> {
  await getDb().run(sql`UPDATE rate_limits SET count = MAX(count - 1, 0) WHERE key = ${key}`);
}

/** First x-forwarded-for value, trusted only on Vercel. Elsewhere the header can be forged, so null. */
export async function clientIp(): Promise<string | null> {
  if (!getEnv().isVercel) return null;
  try {
    const forwarded = (await headers()).get('x-forwarded-for');
    const first = forwarded?.split(',')[0]?.trim();
    return first ? first : null;
  } catch {
    return null;
  }
}
