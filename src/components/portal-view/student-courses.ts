import 'server-only';
import { desc, eq } from 'drizzle-orm';
import type { BandTone } from '@/lib/attendance';
import { getDb } from '@/lib/db';
import { courses, enrollments } from '@/lib/db/schema';
import { getEnv } from '@/lib/env';
import { loadCourseBundle } from '@/server/queries/course-bundle';
import { buildStudentView } from '@/server/queries/student-view';

/** Plain data for one course card on /me. */
export type CourseCardData = {
  courseId: string;
  code: string;
  title: string;
  section: string;
  semester: string;
  facultyName: string;
  withdrawn: boolean;
  attendance: { percent: number | null; tone: BandTone | null; label: string | null } | null;
  marks: { earned: number; possible: number } | null;
  grade: string | null;
};

/**
 * The signed-in student's own courses that have the portal switched on. Archived courses go to `past`.
 * Each card comes from buildStudentView, so it holds only what the portal settings allow.
 */
export async function loadStudentCourses(studentId: string): Promise<{ current: CourseCardData[]; past: CourseCardData[] }> {
  const rows = await getDb()
    .select({ enrollmentId: enrollments.id, courseId: courses.id, archived: courses.archived })
    .from(enrollments)
    .innerJoin(courses, eq(courses.id, enrollments.courseId))
    .where(eq(enrollments.studentId, studentId))
    .orderBy(desc(courses.createdAt));

  const institutionName = getEnv().institutionName;
  const cards = await Promise.all(
    rows.map(async (row) => {
      const bundle = await loadCourseBundle(row.courseId);
      if (!bundle.settings.portal.visible) return null;
      const view = buildStudentView(bundle, row.enrollmentId, { institutionName });
      if (view === null) return null;
      const card: CourseCardData = {
        courseId: row.courseId,
        code: view.course.code,
        title: view.course.title,
        section: view.course.section,
        semester: view.course.semester,
        facultyName: view.course.facultyName.trim(),
        withdrawn: view.status === 'withdrawn',
        attendance: view.attendance
          ? {
              percent: view.attendance.summary.percent,
              tone: view.attendance.summary.band?.tone ?? null,
              label: view.attendance.summary.band?.label ?? null,
            }
          : null,
        marks: view.totals ? { earned: view.totals.earned, possible: view.totals.possibleSoFar } : null,
        grade: view.grade ? view.grade.finalLetter : null,
      };
      return { archived: row.archived, card };
    }),
  );

  const present = cards.filter((entry) => entry !== null);
  return {
    current: present.filter((entry) => !entry.archived).map((entry) => entry.card),
    past: present.filter((entry) => entry.archived).map((entry) => entry.card),
  };
}
