'use server';

import { and, eq } from 'drizzle-orm';
import { auditStmt } from '@/lib/audit';
import { getDb } from '@/lib/db';
import { enrollments, students } from '@/lib/db/schema';
import { runBatch } from '@/lib/db/writes';
import { fail, ok } from '@/lib/result';
import { setSpecialGradeSchema } from '@/lib/validation/grades';
import { courseAction } from '@/server/action-kit';
import { assertCourseRefs } from '@/server/scope';

const NOT_FOUND = 'Not found.';

/** Sets or clears the special grade (I or P) of one active student. Withdrawn students always show W. */
export const setSpecialGrade = courseAction('manage', setSpecialGradeSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, { enrollmentIds: [input.enrollmentId] }))) return fail(NOT_FOUND);

  const db = getDb();
  const [current] = await db
    .select({
      status: enrollments.status,
      specialGrade: enrollments.specialGrade,
      studentCode: students.studentCode,
    })
    .from(enrollments)
    .innerJoin(students, eq(students.id, enrollments.studentId))
    .where(and(eq(enrollments.courseId, input.courseId), eq(enrollments.id, input.enrollmentId)))
    .limit(1);
  if (!current) return fail(NOT_FOUND);
  if (current.status === 'withdrawn') return fail('Withdrawn students always show W.');
  if (current.specialGrade === input.grade) return ok({ grade: input.grade });

  await runBatch(db, [
    db
      .update(enrollments)
      .set({ specialGrade: input.grade })
      .where(and(eq(enrollments.courseId, input.courseId), eq(enrollments.id, input.enrollmentId))),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'grades.special',
      summary: JSON.stringify({ studentCode: current.studentCode, from: current.specialGrade, to: input.grade }),
    }),
  ]);
  return ok({ grade: input.grade });
});
