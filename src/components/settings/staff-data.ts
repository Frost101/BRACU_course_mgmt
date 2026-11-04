import 'server-only';
import { asc } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { courses, courseStaff, staff } from '@/lib/db/schema';
import { formatDateTime } from '@/lib/dates';
import { getEnv } from '@/lib/env';

export type StaffAssignment = { courseId: string; label: string; attendance: boolean; marks: boolean };

export type StaffListRow = {
  id: string;
  name: string;
  email: string;
  role: 'owner' | 'assistant';
  active: boolean;
  lastLogin: string | null;
  assignments: StaffAssignment[];
};

export type CourseOption = { id: string; label: string; title: string; archived: boolean };

/** Plain rows for the staff table: nothing from the staff row except what the table shows. */
export async function loadStaffList(): Promise<{ rows: StaffListRow[]; courseOptions: CourseOption[] }> {
  const db = getDb();
  const timezone = getEnv().timezone;
  const [staffRows, courseRows, links] = await Promise.all([
    db
      .select({
        id: staff.id,
        name: staff.name,
        email: staff.email,
        role: staff.role,
        active: staff.active,
        lastLoginAt: staff.lastLoginAt,
      })
      .from(staff),
    db.select().from(courses).orderBy(asc(courses.archived), asc(courses.code), asc(courses.section)),
    db.select().from(courseStaff),
  ]);

  const labelOf = new Map(courseRows.map((course) => [course.id, `${course.code} · Sec ${course.section}`]));
  const rows: StaffListRow[] = staffRows.map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    active: row.active,
    lastLogin: row.lastLoginAt ? formatDateTime(row.lastLoginAt.getTime(), timezone) : null,
    assignments: links
      .filter((link) => link.staffId === row.id && labelOf.has(link.courseId))
      .map((link) => ({
        courseId: link.courseId,
        label: labelOf.get(link.courseId) ?? '',
        attendance: link.canAttendance,
        marks: link.canMarks,
      })),
  }));
  rows.sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === 'owner' ? -1 : 1));

  const courseOptions: CourseOption[] = courseRows.map((course) => ({
    id: course.id,
    label: `${course.code} · Sec ${course.section} · ${course.semester}`,
    title: course.title,
    archived: course.archived,
  }));
  return { rows, courseOptions };
}
