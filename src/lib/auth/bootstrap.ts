import { sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { newId } from '@/lib/ids';
import { isValidEmail, normalizeEmail } from '@/lib/students';
import { hashPassword } from './password';
import type { SafeStaff } from './types';

export type EnsureOwnerResult = { status: 'exists' | 'created' | 'missing-env' | 'weak-password' };

const MIN_ADMIN_PASSWORD_LENGTH = 12;

type CountRow = { n: number };

function isUniqueViolation(error: unknown): boolean {
  for (let current: unknown = error; current instanceof Error; current = current.cause) {
    if (/UNIQUE constraint|SQLITE_CONSTRAINT/i.test(current.message)) return true;
  }
  return false;
}

/**
 * Creates the owner from ADMIN_EMAIL and ADMIN_PASSWORD when the staff table is empty.
 * One INSERT ... SELECT ... WHERE NOT EXISTS, so concurrent callers create exactly one row.
 * The owner must change the password at first sign-in.
 */
export async function ensureOwner(): Promise<EnsureOwnerResult> {
  const db = getDb();
  const existing = await db.all<CountRow>(sql`SELECT COUNT(*) AS n FROM staff`);
  if (Number(existing[0]?.n ?? 0) > 0) return { status: 'exists' };

  const { adminEmail, adminPassword } = getEnv();
  const email = normalizeEmail(adminEmail);
  if (email === null || !isValidEmail(email) || adminPassword === null) return { status: 'missing-env' };
  if (adminPassword.length < MIN_ADMIN_PASSWORD_LENGTH) return { status: 'weak-password' };

  const passwordHash = await hashPassword(adminPassword);
  try {
    const result = await db.run(sql`
      INSERT INTO staff (id, name, email, password_hash, role, active, must_change_password, created_at)
      SELECT ${newId()}, ${'Owner'}, ${email}, ${passwordHash}, 'owner', 1, 1, ${Date.now()}
      WHERE NOT EXISTS (SELECT 1 FROM staff)
    `);
    return { status: result.rowsAffected > 0 ? 'created' : 'exists' };
  } catch (error) {
    if (isUniqueViolation(error)) return { status: 'exists' };
    throw error;
  }
}

/** The owner has changed the password but ADMIN_PASSWORD is still set in the environment. */
export function shouldWarnAdminPassword(staff: SafeStaff): boolean {
  return staff.role === 'owner' && !staff.mustChangePassword && getEnv().adminPassword !== null;
}
