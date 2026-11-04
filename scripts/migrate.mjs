// Applies the SQL migrations in ./drizzle. Plain JavaScript so it runs before the app is built.
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';

for (const file of ['.env.local', '.env']) {
  try {
    process.loadEnvFile(file);
  } catch {
    // The file is optional.
  }
}

function setting(name) {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

const isVercel = Boolean(setting('VERCEL'));
const vercelEnv = setting('VERCEL_ENV');

if (vercelEnv && vercelEnv !== 'production') {
  console.log('Preview build: migrations skipped');
  process.exit(0);
}

const url = setting('TURSO_DATABASE_URL') ?? setting('DATABASE_URL') ?? (isVercel ? undefined : 'file:./data/portal.db');
const authToken = setting('TURSO_AUTH_TOKEN') ?? setting('DATABASE_AUTH_TOKEN');

if (!url) {
  fail('Migrations need a database. Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in the Vercel project environment variables, then deploy again.');
}

const isFile = url.startsWith('file:');

function filePathOf(fileUrl) {
  const path = fileUrl.slice('file:'.length).replace(/^\/\//, '');
  return resolve(process.cwd(), path.split('?')[0] ?? path);
}

function describeTarget() {
  if (isFile) return filePathOf(url);
  try {
    return new URL(url).host;
  } catch {
    return 'the configured database';
  }
}

if (isFile) {
  mkdirSync(dirname(filePathOf(url)), { recursive: true });
}

const client = isFile ? createClient({ url, concurrency: 1 }) : createClient({ url, authToken });
const migrationsFolder = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'drizzle');

try {
  await migrate(drizzle({ client }), { migrationsFolder });
  console.log(`Migrations applied to ${describeTarget()}`);
} catch (error) {
  fail(`Migration failed: ${error instanceof Error ? error.message : String(error)}`);
} finally {
  client.close();
}
