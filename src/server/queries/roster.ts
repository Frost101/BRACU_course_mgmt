import 'server-only';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { adjustments, attendance, classSessions, enrollments, integrityCases, items, marks } from '@/lib/db/schema';
import { formatDateTime } from '@/lib/dates';
import type { CourseBundle } from '@/server/queries/course-bundle';

/** One row of the students table. Plain JSON, and nothing a view-only user may not see. */
export type RosterRow = {
  enrollmentId: string;
  serial: number | null;
  studentCode: string;
  name: string;
  email: string | null;
  status: 'active' | 'withdrawn';
  /** Staff note. Null unless the viewer can manage. */
  note: string | null;
  /** True when the enrollment has marks, attendance, adjustments or integrity cases. */
  hasData: boolean;
  /** Null unless the viewer can manage. lastSignIn is already formatted. */
  portal: { passwordSet: boolean; lastSignIn: string | null } | null;
};

/** Enrollment ids that own any marks, attendance, adjustments or integrity cases, from the loaded bundle. */
export function enrollmentsWithData(bundle: Pick<CourseBundle, 'marks' | 'attendance' | 'adjustments' | 'integrityCases'>): Set<string> {
  const ids = new Set<string>();
  for (const mark of bundle.marks) ids.add(mark.enrollmentId);
  for (const record of bundle.attendance) ids.add(record.enrollmentId);
  for (const adjustment of bundle.adjustments) ids.add(adjustment.enrollmentId);
  for (const found of bundle.integrityCases) ids.add(found.enrollmentId);
  return ids;
}

export function buildRosterRows(bundle: CourseBundle, options: { canManage: boolean; timezone: string }): RosterRow[] {
  const withData = enrollmentsWithData(bundle);
  return bundle.students.map((student) => ({
    enrollmentId: student.enrollmentId,
    serial: student.serial,
    studentCode: student.studentCode,
    name: student.name,
    email: student.email,
    status: student.status,
    note: options.canManage ? student.note : null,
    hasData: withData.has(student.enrollmentId),
    portal: options.canManage
      ? {
          passwordSet: student.hasPassword,
          lastSignIn: student.lastLoginAt === null ? null : formatDateTime(student.lastLoginAt, options.timezone),
        }
      : null,
  }));
}

/**
 * Counts what would be lost by removing the enrollment, read straight from the database so the
 * check does not depend on what a page loaded earlier. Scoped by the course id.
 */
export async function enrollmentDataCount(courseId: string, enrollmentId: string): Promise<number> {
  const db = getDb();
  const scoped = db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(and(eq(enrollments.courseId, courseId), eq(enrollments.id, enrollmentId)));
  const [markRows, attendanceRows, adjustmentRows, caseRows] = await db.batch([
    db
      .select({ n: sql<number>`count(*)` })
      .from(marks)
      .innerJoin(items, eq(items.id, marks.itemId))
      .where(and(eq(items.courseId, courseId), eq(marks.enrollmentId, enrollmentId))),
    db
      .select({ n: sql<number>`count(*)` })
      .from(attendance)
      .innerJoin(classSessions, eq(classSessions.id, attendance.sessionId))
      .where(and(eq(classSessions.courseId, courseId), inArray(attendance.enrollmentId, scoped))),
    db
      .select({ n: sql<number>`count(*)` })
      .from(adjustments)
      .where(and(eq(adjustments.courseId, courseId), eq(adjustments.enrollmentId, enrollmentId))),
    db
      .select({ n: sql<number>`count(*)` })
      .from(integrityCases)
      .where(and(eq(integrityCases.courseId, courseId), eq(integrityCases.enrollmentId, enrollmentId))),
  ]);
  return [markRows, attendanceRows, adjustmentRows, caseRows].reduce((sum, rows) => sum + Number(rows[0]?.n ?? 0), 0);
}
