import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// PLAN 8 item 1: every page.tsx and route.ts under these areas runs its own guard.

const APP_DIR = path.resolve('src/app');

const GUARDED_AREAS = ['(staff-area)', '/print/', '/api/', '/me', '/account'];

const GUARD_CALLS = [
  'requireCourseAccess(',
  'checkCourseAccess(',
  'requireStaff(',
  'requireOwner(',
  'checkOwner(',
  'checkStaff(',
  'requireStudent(',
  'requireSignedIn(',
];

// Public pages, and the cron route, which checks its own secret.
const ALLOWLIST = [
  'src/app/page.tsx',
  'src/app/forgot',
  'src/app/reset',
  'src/app/staff/login',
  'src/app/staff/forgot',
  'src/app/staff/reset',
  'src/app/styleguide',
  'src/app/api/cron',
];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function relative(file: string): string {
  return path.relative(process.cwd(), file).split(path.sep).join('/');
}

export function isEntryFile(rel: string): boolean {
  return /\/(page\.tsx|route\.ts)$/.test(rel);
}

export function needsGuard(rel: string): boolean {
  if (!isEntryFile(rel)) return false;
  if (ALLOWLIST.some((allowed) => rel === allowed || rel.startsWith(`${allowed}/`))) return false;
  return GUARDED_AREAS.some((area) => rel.includes(area));
}

export function hasGuard(source: string): boolean {
  return GUARD_CALLS.some((call) => source.includes(call));
}

describe('guard coverage', () => {
  it('finds guarded files and allowlists the public ones', () => {
    expect(needsGuard('src/app/(staff-area)/dashboard/page.tsx')).toBe(true);
    expect(needsGuard('src/app/print/courses/[courseId]/grades/page.tsx')).toBe(true);
    expect(needsGuard('src/app/api/courses/[courseId]/backup/route.ts')).toBe(true);
    expect(needsGuard('src/app/me/page.tsx')).toBe(true);
    expect(needsGuard('src/app/account/password/page.tsx')).toBe(true);
    expect(needsGuard('src/app/api/cron/daily/route.ts')).toBe(false);
    expect(needsGuard('src/app/staff/login/page.tsx')).toBe(false);
    expect(needsGuard('src/app/page.tsx')).toBe(false);
    expect(needsGuard('src/app/styleguide/page.tsx')).toBe(false);
    expect(needsGuard('src/app/(staff-area)/dashboard/layout.tsx')).toBe(false);
  });

  it('recognises guard calls', () => {
    expect(hasGuard('const s = await requireStaff();')).toBe(true);
    expect(hasGuard('const a = await checkCourseAccess(id, "view");')).toBe(true);
    expect(hasGuard('export default function Page() { return null; }')).toBe(false);
  });

  it('every page and route under a guarded area calls a guard', () => {
    const missing = walk(APP_DIR)
      .map((file) => ({ rel: relative(file), file }))
      .filter(({ rel }) => needsGuard(rel))
      .filter(({ file }) => !hasGuard(readFileSync(file, 'utf8')))
      .map(({ rel }) => rel);
    expect(missing).toEqual([]);
  });
});
