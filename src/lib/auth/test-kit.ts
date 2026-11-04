// Shared helpers for tests that touch sessions, guards and actions. Not imported by app code.
import { resetDbCache } from '@/lib/db';
import {
  courses,
  courseStaff,
  staff,
  students,
  type CourseRow,
  type StaffRow,
  type StudentRow,
} from '@/lib/db/schema';
import type { Db } from '@/lib/db';
import { resetEnvCache } from '@/lib/env';
import { newId } from '@/lib/ids';
import { DEFAULT_COURSE_SETTINGS } from '@/lib/settings/course-settings';

export type CookieOptions = { httpOnly?: boolean; sameSite?: string; secure?: boolean; path?: string; maxAge?: number };

/** In-memory stand-in for the object that cookies() from next/headers returns. */
export class TestCookieJar {
  readonly values = new Map<string, string>();
  readonly options = new Map<string, CookieOptions>();

  get = (name: string): { name: string; value: string } | undefined => {
    const value = this.values.get(name);
    return value === undefined ? undefined : { name, value };
  };

  set = (name: string, value: string, options?: CookieOptions): void => {
    this.values.set(name, value);
    this.options.set(name, options ?? {});
  };

  delete = (name: string): void => {
    this.values.delete(name);
    this.options.delete(name);
  };

  clear(): void {
    this.values.clear();
    this.options.clear();
  }
}

/** Thrown by the mocked redirect() and notFound() so tests can see where a guard sent the request. */
export class TestNavigation extends Error {
  constructor(
    readonly kind: 'redirect' | 'not-found',
    readonly target: string | null,
  ) {
    super(kind === 'redirect' ? `REDIRECT ${target ?? ''}` : 'NOT_FOUND');
    this.name = 'TestNavigation';
  }
}

/** Points getDb() at a test database for the current test. Call restoreApp() afterwards. */
export function pointAppAtDb(url: string, extraEnv: Record<string, string> = {}): void {
  process.env.DATABASE_URL = url;
  delete process.env.TURSO_DATABASE_URL;
  for (const [key, value] of Object.entries(extraEnv)) process.env[key] = value;
  resetEnvCache();
  resetDbCache();
}

export function restoreApp(previous: Record<string, string | undefined>): void {
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  resetEnvCache();
  resetDbCache();
}

export function snapshotEnv(names: string[]): Record<string, string | undefined> {
  return Object.fromEntries(names.map((name) => [name, process.env[name]]));
}

export async function addStaff(db: Db, overrides: Partial<StaffRow> = {}): Promise<StaffRow> {
  const id = overrides.id ?? newId();
  const row: StaffRow = {
    id,
    name: 'Test Staff',
    email: `staff-${id.toLowerCase()}@example.test`,
    passwordHash: 'not-a-real-hash',
    role: 'assistant',
    active: true,
    mustChangePassword: false,
    createdAt: new Date(),
    lastLoginAt: null,
    ...overrides,
  };
  await db.insert(staff).values(row);
  return row;
}

export async function addStudent(db: Db, overrides: Partial<StudentRow> = {}): Promise<StudentRow> {
  const id = overrides.id ?? newId();
  const row: StudentRow = {
    id,
    studentCode: `2${Math.floor(Math.random() * 1e7).toString().padStart(7, '0')}`,
    name: 'Test Student',
    email: null,
    passwordHash: null,
    passwordSetAt: null,
    mustChangePassword: false,
    createdAt: new Date(),
    lastLoginAt: null,
    ...overrides,
  };
  await db.insert(students).values(row);
  return row;
}

export async function addCourse(db: Db, overrides: Partial<CourseRow> = {}): Promise<CourseRow> {
  const row: CourseRow = {
    id: newId(),
    code: 'CSE220',
    title: 'Data Structures',
    section: '1',
    semester: 'Fall 2026',
    department: 'CSE',
    facultyName: 'Test Faculty',
    settings: structuredClone(DEFAULT_COURSE_SETTINGS) as unknown as Record<string, unknown>,
    archived: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
  await db.insert(courses).values(row);
  return row;
}

export async function assign(db: Db, courseId: string, staffId: string, flags: { attendance?: boolean; marks?: boolean } = {}): Promise<void> {
  await db.insert(courseStaff).values({
    courseId,
    staffId,
    canAttendance: flags.attendance === true,
    canMarks: flags.marks === true,
  });
}
