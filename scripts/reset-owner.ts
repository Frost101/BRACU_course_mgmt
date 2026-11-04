// Usage: npm run reset-owner -- owner@example.com --yes
// The new password comes from a hidden prompt, or from RESET_OWNER_PASSWORD when set.
import { existsSync } from 'node:fs';

// Load env files before any module that reads the environment. Static imports run first, so the
// database and env modules are imported dynamically below.
for (const file of ['.env.local', '.env']) {
  if (existsSync(file)) process.loadEnvFile(file);
}

function readHidden(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    if (!input.isTTY || typeof input.setRawMode !== 'function') {
      reject(new Error('No terminal for a hidden prompt. Set RESET_OWNER_PASSWORD instead.'));
      return;
    }
    process.stdout.write(prompt);
    let value = '';
    input.setRawMode(true);
    input.resume();
    input.setEncoding('utf8');
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n' || char === '\u0004') {
          input.setRawMode(false);
          input.pause();
          input.removeListener('data', onData);
          process.stdout.write('\n');
          resolve(value);
          return;
        }
        if (char === '\u0003') {
          input.setRawMode(false);
          process.stdout.write('\n');
          process.exit(130);
        }
        if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
        else value += char;
      }
    };
    input.on('data', onData);
  });
}

function describeHost(url: string): string {
  if (url.startsWith('file:')) return `local file ${url.slice('file:'.length)}`;
  try {
    return new URL(url.replace(/^libsql:/, 'https:')).host;
  } catch {
    return 'unknown host';
  }
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const confirmed = args.includes('--yes');
  const emailArg = args.find((arg) => !arg.startsWith('--'));
  if (!emailArg) {
    console.error('Usage: npm run reset-owner -- <owner email> --yes');
    return 1;
  }

  const { getEnv } = await import('../src/lib/env');
  const { databaseUrl } = getEnv();
  if (databaseUrl === null) {
    console.error('No database is configured. Set TURSO_DATABASE_URL (or DATABASE_URL).');
    return 1;
  }
  console.log(`Database: ${describeHost(databaseUrl)}`);
  if (!confirmed) {
    console.error('This sets a new password for the owner and signs them out everywhere. Run again with --yes to continue.');
    return 1;
  }

  const email = emailArg.trim().toLowerCase();
  const { getDb } = await import('../src/lib/db');
  const { staff, authSessions } = await import('../src/lib/db/schema');
  const { runBatch } = await import('../src/lib/db/writes');
  const { auditStmt } = await import('../src/lib/audit');
  const { checkPasswordRules, hashPassword } = await import('../src/lib/auth/password');
  const { and, eq } = await import('drizzle-orm');

  const db = getDb();
  const owner = (await db.select().from(staff).where(and(eq(staff.email, email), eq(staff.role, 'owner'))).limit(1))[0];
  if (!owner) {
    console.error('No owner account has that email.');
    return 1;
  }

  const password = process.env.RESET_OWNER_PASSWORD ?? (await readHidden('New password: '));
  const problem = checkPasswordRules(password, { role: 'staff', email: owner.email });
  if (problem !== null) {
    console.error(problem);
    return 1;
  }

  const passwordHash = await hashPassword(password);
  await runBatch(db, [
    db.update(staff).set({ passwordHash, mustChangePassword: true, active: true }).where(eq(staff.id, owner.id)),
    db.delete(authSessions).where(and(eq(authSessions.userType, 'staff'), eq(authSessions.userId, owner.id))),
    auditStmt(db, {
      courseId: null,
      actorType: 'system',
      actorId: null,
      action: 'staff.reset_owner',
      summary: JSON.stringify({ staffId: owner.id }),
    }),
  ]);
  console.log('Done. The owner must choose a new password at the next sign-in.');
  return 0;
}

main().then(
  (code) => {
    process.exit(code);
  },
  (error: unknown) => {
    console.error('Reset failed:', error instanceof Error ? error.message : 'unknown error');
    process.exit(1);
  },
);
