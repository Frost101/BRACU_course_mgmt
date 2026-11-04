import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDbCache } from '@/lib/db';
import { staff } from '@/lib/db/schema';
import { resetEnvCache } from '@/lib/env';
import { createTestDb, type TestDb } from '@/test/db';
import { ensureOwner, shouldWarnAdminPassword } from './bootstrap';
import { verifyPassword } from './password';
import type { SafeStaff } from './types';

describe('ensureOwner', () => {
  let testDb: TestDb;

  function setEnv(email: string | null, password: string | null) {
    vi.stubEnv('DATABASE_URL', testDb.url);
    vi.stubEnv('ADMIN_EMAIL', email ?? '');
    vi.stubEnv('ADMIN_PASSWORD', password ?? '');
    resetEnvCache();
    resetDbCache();
  }

  beforeEach(async () => {
    testDb = await createTestDb();
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    resetDbCache();
    resetEnvCache();
    await testDb.cleanup();
  });

  it('creates the owner on an empty table, with must_change_password', async () => {
    setEnv('Owner@Example.Test', 'a long first password');
    expect(await ensureOwner()).toEqual({ status: 'created' });
    const rows = await testDb.db.select().from(staff);
    expect(rows).toHaveLength(1);
    const owner = rows[0];
    expect(owner).toMatchObject({ email: 'owner@example.test', role: 'owner', active: true, mustChangePassword: true });
    expect(owner?.createdAt).toBeInstanceOf(Date);
    expect(await verifyPassword('a long first password', owner?.passwordHash)).toBe(true);
  });

  it('reports exists when a staff row is already there', async () => {
    setEnv('owner@example.test', 'a long first password');
    expect(await ensureOwner()).toEqual({ status: 'created' });
    expect(await ensureOwner()).toEqual({ status: 'exists' });
    expect(await testDb.db.select().from(staff)).toHaveLength(1);
  });

  it('reports exists without needing env when staff exist', async () => {
    setEnv('owner@example.test', 'a long first password');
    await ensureOwner();
    setEnv(null, null);
    expect(await ensureOwner()).toEqual({ status: 'exists' });
  });

  it('refuses a password under 12 characters', async () => {
    setEnv('owner@example.test', 'short-pass-1');
    expect(await ensureOwner()).toEqual({ status: 'created' });
    await testDb.db.delete(staff);
    setEnv('owner@example.test', 'short-pass');
    expect(await ensureOwner()).toEqual({ status: 'weak-password' });
    expect(await testDb.db.select().from(staff)).toHaveLength(0);
  });

  it('reports missing-env without email or password', async () => {
    setEnv(null, 'a long first password');
    expect(await ensureOwner()).toEqual({ status: 'missing-env' });
    setEnv('owner@example.test', null);
    expect(await ensureOwner()).toEqual({ status: 'missing-env' });
    setEnv('not an email', 'a long first password');
    expect(await ensureOwner()).toEqual({ status: 'missing-env' });
  });

  it('creates exactly one owner under concurrent calls', async () => {
    setEnv('owner@example.test', 'a long first password');
    const results = await Promise.all(Array.from({ length: 6 }, () => ensureOwner()));
    expect(results.filter((r) => r.status === 'created')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'exists')).toHaveLength(5);
    expect(await testDb.db.select().from(staff)).toHaveLength(1);
  });
});

describe('shouldWarnAdminPassword', () => {
  const owner: SafeStaff = {
    id: 's1',
    name: 'Owner',
    email: 'owner@example.test',
    role: 'owner',
    active: true,
    mustChangePassword: false,
    createdAt: new Date(0),
    lastLoginAt: null,
  };

  afterEach(() => {
    vi.unstubAllEnvs();
    resetEnvCache();
  });

  it('warns the owner once the password was changed but ADMIN_PASSWORD is still set', () => {
    vi.stubEnv('ADMIN_PASSWORD', 'a long first password');
    resetEnvCache();
    expect(shouldWarnAdminPassword(owner)).toBe(true);
    expect(shouldWarnAdminPassword({ ...owner, mustChangePassword: true })).toBe(false);
    expect(shouldWarnAdminPassword({ ...owner, role: 'assistant' })).toBe(false);
  });

  it('does not warn when ADMIN_PASSWORD is gone', () => {
    vi.stubEnv('ADMIN_PASSWORD', '');
    resetEnvCache();
    expect(shouldWarnAdminPassword(owner)).toBe(false);
  });
});
