import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDbCache } from '@/lib/db';
import { auditLog } from '@/lib/db/schema';
import { runBatch } from '@/lib/db/writes';
import { resetEnvCache } from '@/lib/env';
import { createTestDb, type TestDb } from '@/test/db';
import { audit, auditStmt } from './audit';

const entry = { courseId: null, actorType: 'system', actorId: null, action: 'test.run', summary: '{"n":1}' } as const;

describe('audit', () => {
  let testDb: TestDb;

  beforeEach(async () => {
    testDb = await createTestDb();
    resetEnvCache();
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    resetDbCache();
    resetEnvCache();
    await testDb.cleanup();
  });

  it('auditStmt writes inside a batch', async () => {
    await runBatch(testDb.db, [auditStmt(testDb.db, entry)]);
    const rows = await testDb.db.select().from(auditLog);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject(entry);
    expect(rows[0]?.id).toMatch(/^[0-9A-Za-z]{16}$/);
  });

  it('audit writes a row through getDb', async () => {
    vi.stubEnv('DATABASE_URL', testDb.url);
    await audit({ ...entry, courseId: 'course-1', actorType: 'staff', actorId: 'staff-1' });
    const rows = await testDb.db.select().from(auditLog);
    expect(rows[0]).toMatchObject({ courseId: 'course-1', actorType: 'staff', actorId: 'staff-1', action: 'test.run' });
  });

  it('audit never throws when the write fails', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubEnv('VERCEL', '1');
    vi.stubEnv('TURSO_DATABASE_URL', '');
    vi.stubEnv('DATABASE_URL', '');
    await expect(audit(entry)).resolves.toBeUndefined();
    expect(errors).toHaveBeenCalled();
  });
});
