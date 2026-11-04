import 'server-only';
import { and, asc, desc, eq } from 'drizzle-orm';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { getDb } from '@/lib/db';
import { courses, courseStaff, type CourseRow } from '@/lib/db/schema';
import { routes } from '@/lib/routes';
import { parseCourseSettings } from '@/lib/settings/course-settings';
import { getCurrentUser } from './session';
import type { Capability, CourseAccess, SafeStaff, SafeStudent } from './types';

export type DenyReason = 'signed-out' | 'must-change-password' | 'no-access' | 'archived';
export type Resolved<T> = { ok: true; value: T } | { ok: false; reason: DenyReason };
export type CourseAccessResult = { ok: true; access: CourseAccess } | { ok: false; reason: DenyReason };

const ALL_CAPS: readonly Capability[] = ['view', 'attendance', 'marks', 'manage'];

const loadCourse = cache(async (courseId: string): Promise<CourseRow | null> => {
  const rows = await getDb().select().from(courses).where(eq(courses.id, courseId)).limit(1);
  return rows[0] ?? null;
});

const loadAssignment = cache(async (courseId: string, staffId: string) => {
  const rows = await getDb()
    .select()
    .from(courseStaff)
    .where(and(eq(courseStaff.courseId, courseId), eq(courseStaff.staffId, staffId)))
    .limit(1);
  return rows[0] ?? null;
});

/** Owners get every capability. Assistants get view plus their flags, and only on assigned courses. */
export async function getCapabilities(staff: SafeStaff, courseId: string): Promise<Capability[]> {
  if (!staff.active) return [];
  if (staff.role === 'owner') {
    return (await loadCourse(courseId)) === null ? [] : [...ALL_CAPS];
  }
  const link = await loadAssignment(courseId, staff.id);
  if (link === null) return [];
  const caps: Capability[] = ['view'];
  if (link.canAttendance) caps.push('attendance');
  if (link.canMarks) caps.push('marks');
  return caps;
}

// ---- Resolvers (no redirects): the shared core of every guard ----

export async function resolveStaff(options: { owner?: boolean } = {}): Promise<Resolved<SafeStaff>> {
  const user = await getCurrentUser();
  if (user === null || user.type !== 'staff') return { ok: false, reason: 'signed-out' };
  if (user.staff.mustChangePassword) return { ok: false, reason: 'must-change-password' };
  if (options.owner && user.staff.role !== 'owner') return { ok: false, reason: 'no-access' };
  return { ok: true, value: user.staff };
}

export async function resolveStudent(): Promise<Resolved<SafeStudent>> {
  const user = await getCurrentUser();
  if (user === null || user.type !== 'student') return { ok: false, reason: 'signed-out' };
  if (user.student.mustChangePassword) return { ok: false, reason: 'must-change-password' };
  return { ok: true, value: user.student };
}

/**
 * Archived courses refuse every capability except view, unless allowArchived is set.
 * Order of reasons: signed-out, must-change-password, no-access, archived.
 */
export async function resolveCourseAccess(
  courseId: string,
  cap: Capability,
  opts: { allowArchived?: boolean } = {},
): Promise<CourseAccessResult> {
  const staffResult = await resolveStaff();
  if (!staffResult.ok) return staffResult;
  const staff = staffResult.value;
  const course = await loadCourse(courseId);
  if (course === null) return { ok: false, reason: 'no-access' };
  const caps = await getCapabilities(staff, courseId);
  if (!caps.includes(cap)) return { ok: false, reason: 'no-access' };
  if (course.archived && cap !== 'view' && !opts.allowArchived) return { ok: false, reason: 'archived' };
  return {
    ok: true,
    access: { staff, course, settings: parseCourseSettings(course.settings), caps, readOnly: course.archived },
  };
}

/** Route handlers and actions: null on any failure. */
export async function checkCourseAccess(
  courseId: string,
  cap: Capability,
  opts: { allowArchived?: boolean } = {},
): Promise<CourseAccess | null> {
  const result = await resolveCourseAccess(courseId, cap, opts);
  return result.ok ? result.access : null;
}

export async function checkStaff(): Promise<SafeStaff | null> {
  const result = await resolveStaff();
  return result.ok ? result.value : null;
}

export async function checkOwner(): Promise<SafeStaff | null> {
  const result = await resolveStaff({ owner: true });
  return result.ok ? result.value : null;
}

export async function checkStudent(): Promise<SafeStudent | null> {
  const result = await resolveStudent();
  return result.ok ? result.value : null;
}

// ---- Page guards: redirect or notFound(), never return on failure ----

function leave(reason: DenyReason, signIn: string): never {
  if (reason === 'signed-out') redirect(signIn);
  if (reason === 'must-change-password') redirect(routes.accountPassword());
  notFound();
}

/** Any signed-in user, staff or student. Does not enforce the forced password change. */
export async function requireSignedIn() {
  const user = await getCurrentUser();
  if (user === null) redirect(routes.home());
  return user;
}

export async function requireStaff(): Promise<SafeStaff> {
  const result = await resolveStaff();
  if (!result.ok) leave(result.reason, routes.staffLogin());
  return result.value;
}

export async function requireOwner(): Promise<SafeStaff> {
  const result = await resolveStaff({ owner: true });
  if (!result.ok) leave(result.reason, routes.staffLogin());
  return result.value;
}

export async function requireStudent(): Promise<SafeStudent> {
  const result = await resolveStudent();
  if (!result.ok) leave(result.reason, routes.home());
  return result.value;
}

/** Pages: archived courses still pass (readOnly is true), a missing course or capability is a 404. */
export async function requireCourseAccess(courseId: string, cap: Capability): Promise<CourseAccess> {
  const result = await resolveCourseAccess(courseId, cap, { allowArchived: true });
  if (!result.ok) leave(result.reason, routes.staffLogin());
  return result.access;
}

/** Courses the staff member can view, each with their capabilities. Active courses first, then newest first. */
export async function listAccessibleCourses(staff: SafeStaff): Promise<Array<CourseRow & { caps: Capability[] }>> {
  if (!staff.active) return [];
  const db = getDb();
  if (staff.role === 'owner') {
    const rows = await db.select().from(courses).orderBy(asc(courses.archived), desc(courses.createdAt));
    return rows.map((course) => ({ ...course, caps: [...ALL_CAPS] }));
  }
  const rows = await db
    .select({ course: courses, canAttendance: courseStaff.canAttendance, canMarks: courseStaff.canMarks })
    .from(courseStaff)
    .innerJoin(courses, eq(courses.id, courseStaff.courseId))
    .where(eq(courseStaff.staffId, staff.id))
    .orderBy(asc(courses.archived), desc(courses.createdAt));
  return rows.map(({ course, canAttendance, canMarks }) => {
    const caps: Capability[] = ['view'];
    if (canAttendance) caps.push('attendance');
    if (canMarks) caps.push('marks');
    return { ...course, caps };
  });
}
