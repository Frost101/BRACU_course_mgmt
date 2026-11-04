import { defineConfig } from 'drizzle-kit';

for (const file of ['.env.local', '.env']) {
  try {
    process.loadEnvFile(file);
  } catch {
    // The file is optional.
  }
}

const url = process.env.TURSO_DATABASE_URL || process.env.DATABASE_URL || 'file:./data/portal.db';
const authToken = process.env.TURSO_AUTH_TOKEN || process.env.DATABASE_AUTH_TOKEN || undefined;
const remote = url.startsWith('libsql:') || url.startsWith('https:');

const common = { schema: './src/lib/db/schema.ts', out: './drizzle' } as const;

export default remote
  ? defineConfig({ ...common, dialect: 'turso', dbCredentials: { url, authToken } })
  : defineConfig({ ...common, dialect: 'sqlite', dbCredentials: { url } });
