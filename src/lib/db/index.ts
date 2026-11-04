import { createClient, LibsqlError, type Client } from '@libsql/client';
import { drizzle, type LibSQLDatabase } from 'drizzle-orm/libsql';
import { getEnv } from '@/lib/env';
import * as schema from './schema';

export type Db = LibSQLDatabase<typeof schema> & { $client: Client };

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super('No database is configured. Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN (or DATABASE_URL).');
    this.name = 'DatabaseNotConfiguredError';
  }
}

export type CreateDbOptions = { url: string; authToken?: string | null };

function createLibsqlClient({ url, authToken }: CreateDbOptions): Client {
  if (!url.startsWith('file:')) {
    return createClient({ url, authToken: authToken ?? undefined });
  }
  // The local client keeps a pool of connections and PRAGMAs apply per connection. One connection
  // means the PRAGMA below runs before any later statement.
  const client = createClient({ url, concurrency: 1 });
  client.execute('PRAGMA foreign_keys = ON').catch((error: unknown) => {
    console.error('Could not enable foreign key checks', error);
  });
  return client;
}

export function createDb(options: CreateDbOptions): { db: Db; client: Client } {
  const client = createLibsqlClient(options);
  return { db: drizzle({ client, schema }), client };
}

const globalForDb = globalThis as typeof globalThis & { __coursePortalDb?: { url: string; db: Db } };

/** Memoized on globalThis so dev hot reload reuses the connection. */
export function getDb(): Db {
  const { databaseUrl, databaseAuthToken } = getEnv();
  if (databaseUrl === null) throw new DatabaseNotConfiguredError();
  const existing = globalForDb.__coursePortalDb;
  if (existing && existing.url === databaseUrl) return existing.db;
  const { db } = createDb({ url: databaseUrl, authToken: databaseAuthToken });
  globalForDb.__coursePortalDb = { url: databaseUrl, db };
  return db;
}

/** Closes and forgets the memoized connection. Tests use it to switch databases. */
export function resetDbCache(): void {
  const existing = globalForDb.__coursePortalDb;
  globalForDb.__coursePortalDb = undefined;
  existing?.db.$client.close();
}

const DATABASE_FAILURE =
  /SQLITE_|libsql|database is locked|no such (table|column)|unable to open database|connection (refused|reset|closed)|ECONNREFUSED|ECONNRESET|ENOTFOUND|ETIMEDOUT|fetch failed|unauthorized|authentication|token|stream not found|ConnectionFailed|Unable to open connection|database.*(archived|not found|disabled)/i;

export function isDatabaseError(error: unknown): boolean {
  if (error instanceof DatabaseNotConfiguredError) return true;
  if (error instanceof LibsqlError) return true;
  if (!(error instanceof Error)) return false;
  if (error.name === 'LibsqlError') return true;
  // Drizzle wraps driver errors and keeps the original in `cause`.
  return DATABASE_FAILURE.test(error.message) || (error.cause !== undefined && isDatabaseError(error.cause));
}
