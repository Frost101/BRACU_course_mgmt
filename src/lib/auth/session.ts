import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { and, eq, ne } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { getDb } from '@/lib/db';
import { authSessions, staff, students } from '@/lib/db/schema';
import { runBatch, type Stmt } from '@/lib/db/writes';
import { getEnv } from '@/lib/env';
import type { CurrentUser, SafeStaff, SafeStudent } from './types';

export const SESSION_COOKIE = 'cp_session';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const STAFF_LIFETIME_MS = 30 * DAY_MS;
const STUDENT_LIFETIME_MS = 12 * HOUR_MS;
const STUDENT_PERSISTENT_LIFETIME_MS = 30 * DAY_MS;
const LAST_SEEN_INTERVAL_MS = HOUR_MS;

export type UserType = 'staff' | 'student';

/** 32 random bytes, base64url. This is what the cookie holds. */
export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

/** SHA-256 hex of the token. This is the row id, so a database leak does not leak live sessions. */
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Staff: 30 days, cookie with Max-Age. Students: 12 hours with a session cookie (no Max-Age),
 * or 30 days with Max-Age when "Keep me signed in" is checked.
 */
export function sessionLifetime(type: UserType, persistent: boolean): { ttlMs: number; maxAgeSeconds: number | null } {
  if (type === 'staff') return { ttlMs: STAFF_LIFETIME_MS, maxAgeSeconds: STAFF_LIFETIME_MS / 1000 };
  if (persistent) return { ttlMs: STUDENT_PERSISTENT_LIFETIME_MS, maxAgeSeconds: STUDENT_PERSISTENT_LIFETIME_MS / 1000 };
  return { ttlMs: STUDENT_LIFETIME_MS, maxAgeSeconds: null };
}

/** True when last_seen_at is old enough to be written again. */
export function shouldTouchSession(lastSeenAt: Date, now: Date): boolean {
  return now.getTime() - lastSeenAt.getTime() >= LAST_SEEN_INTERVAL_MS;
}

async function readCookieToken(): Promise<string | null> {
  const jar = await cookies();
  const value = jar.get(SESSION_COOKIE)?.value;
  return value ? value : null;
}

/**
 * Starts a session and sets the cookie. Deletes the row of any session the browser already has.
 * Only call from a server action or route handler.
 */
export async function createSession(type: UserType, userId: string, options: { persistent: boolean }): Promise<void> {
  const db = getDb();
  const now = new Date();
  const jar = await cookies();
  const oldToken = jar.get(SESSION_COOKIE)?.value;
  const token = generateSessionToken();
  const { ttlMs, maxAgeSeconds } = sessionLifetime(type, options.persistent);
  const stmts: Stmt[] = [];
  if (oldToken) stmts.push(db.delete(authSessions).where(eq(authSessions.id, hashSessionToken(oldToken))));
  stmts.push(
    db.insert(authSessions).values({
      id: hashSessionToken(token),
      userType: type,
      userId,
      expiresAt: new Date(now.getTime() + ttlMs),
      createdAt: now,
      lastSeenAt: now,
    }),
  );
  stmts.push(
    type === 'staff'
      ? db.update(staff).set({ lastLoginAt: now }).where(eq(staff.id, userId))
      : db.update(students).set({ lastLoginAt: now }).where(eq(students.id, userId)),
  );
  await runBatch(db, stmts);
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: getEnv().isProduction,
    path: '/',
    ...(maxAgeSeconds === null ? {} : { maxAge: maxAgeSeconds }),
  });
}

async function loadCurrentUser(): Promise<CurrentUser | null> {
  const token = await readCookieToken();
  if (token === null) return null;
  const db = getDb();
  const sessionId = hashSessionToken(token);
  const rows = await db
    .select({
      session: authSessions,
      staff: {
        id: staff.id,
        name: staff.name,
        email: staff.email,
        role: staff.role,
        active: staff.active,
        mustChangePassword: staff.mustChangePassword,
        createdAt: staff.createdAt,
        lastLoginAt: staff.lastLoginAt,
      },
      student: {
        id: students.id,
        studentCode: students.studentCode,
        name: students.name,
        email: students.email,
        passwordSetAt: students.passwordSetAt,
        mustChangePassword: students.mustChangePassword,
        createdAt: students.createdAt,
        lastLoginAt: students.lastLoginAt,
      },
    })
    .from(authSessions)
    .leftJoin(staff, and(eq(authSessions.userType, 'staff'), eq(authSessions.userId, staff.id)))
    .leftJoin(students, and(eq(authSessions.userType, 'student'), eq(authSessions.userId, students.id)))
    .where(eq(authSessions.id, sessionId))
    .limit(1);
  const row = rows[0];
  if (!row) return null;

  const now = new Date();
  const staffUser: SafeStaff | null = row.staff && row.staff.id !== null ? row.staff : null;
  const studentUser: SafeStudent | null = row.student && row.student.id !== null ? row.student : null;
  const user =
    row.session.userType === 'staff'
      ? staffUser !== null && staffUser.active
        ? ({ type: 'staff', staff: staffUser, sessionId } as const)
        : null
      : studentUser !== null
        ? ({ type: 'student', student: studentUser, sessionId } as const)
        : null;

  if (row.session.expiresAt.getTime() <= now.getTime() || user === null) {
    await db.delete(authSessions).where(eq(authSessions.id, sessionId));
    return null;
  }
  if (shouldTouchSession(row.session.lastSeenAt, now)) {
    try {
      await db.update(authSessions).set({ lastSeenAt: now }).where(eq(authSessions.id, sessionId));
    } catch (error) {
      console.error('Could not update session last seen time', error);
    }
  }
  return user;
}

/** The signed-in user for this request, or null. Never sets cookies, so it is safe while rendering. */
export const getCurrentUser = cache(loadCurrentUser);

/** Server actions only: deletes the session row and the cookie. */
export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await getDb().delete(authSessions).where(eq(authSessions.id, hashSessionToken(token)));
  }
  jar.delete(SESSION_COOKIE);
}

/** Deletes every session of one user. Does not touch cookies. */
export async function destroyAllSessions(type: UserType, userId: string): Promise<void> {
  await getDb()
    .delete(authSessions)
    .where(and(eq(authSessions.userType, type), eq(authSessions.userId, userId)));
}

/** Deletes every other session of the signed-in user and keeps the current one. */
export async function destroyOtherSessions(): Promise<void> {
  const token = await readCookieToken();
  if (token === null) return;
  const db = getDb();
  const currentId = hashSessionToken(token);
  const current = (await db.select().from(authSessions).where(eq(authSessions.id, currentId)).limit(1))[0];
  if (!current) return;
  await db
    .delete(authSessions)
    .where(
      and(eq(authSessions.userType, current.userType), eq(authSessions.userId, current.userId), ne(authSessions.id, currentId)),
    );
}
