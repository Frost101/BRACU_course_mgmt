import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import type { Client } from '@libsql/client';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { createDb, type Db } from '@/lib/db';
import { newId } from '@/lib/ids';

export type TestDb = { db: Db; client: Client; url: string; cleanup: () => Promise<void> };

const DB_DIR = path.resolve('test-artifacts', 'db');

/** A fresh, fully migrated SQLite file. Call cleanup() when the test file is done. */
export async function createTestDb(): Promise<TestDb> {
  await mkdir(DB_DIR, { recursive: true });
  const file = path.join(DB_DIR, `${newId()}.db`);
  const url = `file:${file}`;
  const { db, client } = createDb({ url });
  await migrate(db, { migrationsFolder: path.resolve('drizzle') });
  const cleanup = async () => {
    client.close();
    await Promise.all(['', '-wal', '-shm', '-journal'].map((suffix) => rm(`${file}${suffix}`, { force: true })));
  };
  return { db, client, url, cleanup };
}
