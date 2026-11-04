'use server';

import { and, eq } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { courses } from '@/lib/db/schema';
import { fail, ok } from '@/lib/result';
import { routes } from '@/lib/routes';
import { normalizeCourseCode, normalizeSemester } from '@/lib/students';
import type { CourseSnapshot } from '@/lib/snapshot';
import { createCourseSchema } from '@/lib/validation/courses';
import { ownerAction } from '@/server/action-kit';
import {
  exportCourseSnapshot,
  insertCourseSnapshot,
  snapshotFromTemplate,
  SnapshotValidationError,
  type CourseInfo,
} from '@/server/services/course-snapshot';

/** Creates a course from a template or by copying the structure of another course. Goes on to the roster import. */
export const createCourse = ownerAction(createCourseSchema, async ({ input, staff }) => {
  const db = getDb();
  const info: CourseInfo = {
    code: normalizeCourseCode(input.code),
    title: input.title,
    section: input.section,
    semester: normalizeSemester(`${input.season} ${input.year}`),
    department: input.department,
    facultyName: input.facultyName,
  };

  const duplicate = await db
    .select({ id: courses.id })
    .from(courses)
    .where(and(eq(courses.code, info.code), eq(courses.section, info.section), eq(courses.semester, info.semester)))
    .limit(1);
  if (duplicate.length > 0) return fail('That course already exists.', { code: 'That course already exists.' });

  const includeSessions = input.setup === 'copy' && input.includeSessions;
  let snapshot: CourseSnapshot;
  if (input.setup === 'copy') {
    const source = await db.select({ id: courses.id }).from(courses).where(eq(courses.id, input.sourceCourseId)).limit(1);
    if (source.length === 0) return fail('Not found.', { sourceCourseId: 'That course no longer exists.' });
    snapshot = await exportCourseSnapshot(input.sourceCourseId, { includeData: false, includeSessions });
    // The announcement belongs to the old class.
    snapshot.settings.portal.announcement = '';
  } else {
    snapshot = snapshotFromTemplate(input.setup, info);
  }

  try {
    const created = await insertCourseSnapshot(snapshot, { staffId: staff.id }, {
      includeData: false,
      includeSessions,
      unpublishItems: true,
      overrides: info,
    });
    return ok({ redirectTo: routes.studentsImport(created.courseId) });
  } catch (error) {
    if (error instanceof SnapshotValidationError) return fail(error.message);
    throw error;
  }
});
