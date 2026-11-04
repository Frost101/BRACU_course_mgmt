'use server';

import { and, eq, inArray } from 'drizzle-orm';
import { auditStmt, audit } from '@/lib/audit';
import { getDb } from '@/lib/db';
import { deleteEnrollmentStmts } from '@/lib/db/deletes';
import { enrollments, students } from '@/lib/db/schema';
import { runBatch, type Stmt } from '@/lib/db/writes';
import { fail, ok } from '@/lib/result';
import { routes } from '@/lib/routes';
import { isValidEmail, normalizeEmail } from '@/lib/students';
import {
  addStudentSchema,
  applyRosterImportSchema,
  issueCredentialsBatchSchema,
  previewRosterImportSchema,
  removeEnrollmentSchema,
  resetStudentPasswordSchema,
  setEnrollmentStatusSchema,
  updateStudentSchema,
} from '@/lib/validation/roster';
import { courseAction } from '@/server/action-kit';
import { enrollmentDataCount } from '@/server/queries/roster';
import { assertCourseRefs } from '@/server/scope';
import { CredentialsError, issueStudentPasswords, sendCredentialsEmails } from '@/server/services/credentials';
import { applyRoster, previewRoster, type RosterApplyResult, type RosterInputRow } from '@/server/services/roster';

const NOT_FOUND = 'Not found.';
const EMAIL_TAKEN = 'That email is used by another student.';
const IN_LIST_LIMIT = 500;

function chunks<T>(values: readonly T[]): T[][] {
  const parts: T[][] = [];
  for (let start = 0; start < values.length; start += IN_LIST_LIMIT) parts.push(values.slice(start, start + IN_LIST_LIMIT));
  return parts;
}

/** Maps a roster service message to the form field it is about. */
function fieldOfMessage(message: string): string {
  if (/^(Student ID|Duplicate student ID)/.test(message)) return 'studentCode';
  if (/^(Email|Duplicate email)/.test(message)) return 'email';
  return 'name';
}

export const addStudent = courseAction('manage', addStudentSchema, async ({ input, staff }) => {
  const email = normalizeEmail(input.email);
  const row: RosterInputRow = { studentCode: input.studentCode, name: input.name, email, serial: input.serial };

  const preview = await previewRoster(input.courseId, [row]);
  const found = preview.rows[0];
  if (!found) return fail('Something went wrong. Try again.');
  if (found.status === 'error') {
    const message = found.message ?? 'Check the highlighted fields.';
    return fail(message, { [fieldOfMessage(message)]: message });
  }
  if (found.status === 'unchanged' || found.status === 'update') {
    return fail('That student is already in this course.', { studentCode: 'That student is already in this course.' });
  }
  if (found.warnings.some((warning) => warning.startsWith('Email already used'))) {
    return fail(EMAIL_TAKEN, { email: EMAIL_TAKEN });
  }

  const result = await applyRoster(input.courseId, [row], { staffId: staff.id }, { pastSessionsStatusKey: null, updateExisting: false });
  await audit({
    courseId: input.courseId,
    actorType: 'staff',
    actorId: staff.id,
    action: 'roster.add',
    summary: JSON.stringify({ studentCode: found.studentCode, added: result.added, enrolled: result.enrolled }),
  });
  return ok({ studentCode: found.studentCode });
});

export const updateStudent = courseAction('manage', updateStudentSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, { enrollmentIds: [input.enrollmentId] }))) return fail(NOT_FOUND);

  const email = normalizeEmail(input.email);
  if (email !== null && !isValidEmail(email)) return fail('Check the highlighted fields.', { email: 'Enter a valid email.' });
  if (input.serial !== null && !Number.isInteger(input.serial)) {
    return fail('Check the highlighted fields.', { serial: 'Enter a whole number.' });
  }

  const db = getDb();
  const [current] = await db
    .select({
      studentId: students.id,
      studentCode: students.studentCode,
      name: students.name,
      email: students.email,
      serial: enrollments.serial,
      note: enrollments.note,
    })
    .from(enrollments)
    .innerJoin(students, eq(students.id, enrollments.studentId))
    .where(and(eq(enrollments.courseId, input.courseId), eq(enrollments.id, input.enrollmentId)))
    .limit(1);
  if (!current) return fail(NOT_FOUND);

  if (email !== null) {
    const owners = await db.select({ id: students.id }).from(students).where(eq(students.email, email)).limit(2);
    if (owners.some((owner) => owner.id !== current.studentId)) return fail(EMAIL_TAKEN, { email: EMAIL_TAKEN });
  }

  const note = input.note === '' ? null : input.note;
  const changed = [
    current.name !== input.name ? 'name' : null,
    current.email !== email ? 'email' : null,
    current.serial !== input.serial ? 'serial' : null,
    current.note !== note ? 'note' : null,
  ].filter((field): field is string => field !== null);

  await runBatch(db, [
    db.update(students).set({ name: input.name, email }).where(eq(students.id, current.studentId)),
    db
      .update(enrollments)
      .set({ serial: input.serial, note })
      .where(and(eq(enrollments.courseId, input.courseId), eq(enrollments.id, input.enrollmentId))),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'roster.update',
      summary: JSON.stringify({ studentCode: current.studentCode, changed }),
    }),
  ]);
  return ok({ changed });
});

export const setEnrollmentStatus = courseAction('manage', setEnrollmentStatusSchema, async ({ input, staff }) => {
  const ids = [...new Set(input.enrollmentIds)];
  if (!(await assertCourseRefs(input.courseId, { enrollmentIds: ids }))) return fail(NOT_FOUND);

  const db = getDb();
  const toChange: Array<{ id: string; studentCode: string }> = [];
  for (const part of chunks(ids)) {
    const rows = await db
      .select({ id: enrollments.id, status: enrollments.status, studentCode: students.studentCode })
      .from(enrollments)
      .innerJoin(students, eq(students.id, enrollments.studentId))
      .where(and(eq(enrollments.courseId, input.courseId), inArray(enrollments.id, part)));
    for (const row of rows) if (row.status !== input.status) toChange.push({ id: row.id, studentCode: row.studentCode });
  }
  if (toChange.length === 0) return ok({ changed: 0 });

  const stmts: Stmt[] = chunks(toChange.map((row) => row.id)).map((part) =>
    db
      .update(enrollments)
      .set({ status: input.status })
      .where(and(eq(enrollments.courseId, input.courseId), inArray(enrollments.id, part))),
  );
  stmts.push(
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: input.status === 'withdrawn' ? 'roster.withdraw' : 'roster.reactivate',
      summary: JSON.stringify({
        count: toChange.length,
        students: toChange.slice(0, 50).map((row) => row.studentCode),
      }),
    }),
  );
  await runBatch(db, stmts);
  return ok({ changed: toChange.length });
});

export const removeEnrollment = courseAction('manage', removeEnrollmentSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, { enrollmentIds: [input.enrollmentId] }))) return fail(NOT_FOUND);

  const db = getDb();
  const [current] = await db
    .select({ studentCode: students.studentCode })
    .from(enrollments)
    .innerJoin(students, eq(students.id, enrollments.studentId))
    .where(and(eq(enrollments.courseId, input.courseId), eq(enrollments.id, input.enrollmentId)))
    .limit(1);
  if (!current) return fail(NOT_FOUND);
  if ((await enrollmentDataCount(input.courseId, input.enrollmentId)) > 0) {
    return fail('Has marks or attendance. Mark withdrawn instead.');
  }

  await runBatch(db, [
    ...deleteEnrollmentStmts(db, input.courseId, input.enrollmentId),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'roster.remove',
      summary: JSON.stringify({ studentCode: current.studentCode }),
    }),
  ]);
  return ok({ redirectTo: routes.students(input.courseId) });
});

export const previewRosterImport = courseAction(
  'manage',
  previewRosterImportSchema,
  async ({ input }) => ok(await previewRoster(input.courseId, input.rows)),
  { revalidate: false },
);

export const applyRosterImport = courseAction('manage', applyRosterImportSchema, async ({ input, staff }) => {
  const result: RosterApplyResult = await applyRoster(
    input.courseId,
    input.rows,
    { staffId: staff.id },
    { pastSessionsStatusKey: input.pastSessionsStatusKey, updateExisting: input.updateExisting },
  );
  return ok({ ...result, redirectTo: routes.students(input.courseId) });
});

export const resetStudentPassword = courseAction('manage', resetStudentPasswordSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, { enrollmentIds: [input.enrollmentId] }))) return fail(NOT_FOUND);
  try {
    const [issued] = await issueStudentPasswords(input.courseId, [input.enrollmentId], { staffId: staff.id });
    if (!issued) return fail(NOT_FOUND);

    let emailSent = false;
    let emailError: string | null = null;
    if (input.sendEmail) {
      const [result] = await sendCredentialsEmails(input.courseId, [issued], { staffId: staff.id });
      emailSent = result?.ok === true;
      emailError = emailSent ? null : (result?.error ?? 'The email could not be sent.');
    }
    return ok({
      studentCode: issued.studentCode,
      name: issued.name,
      email: issued.email,
      password: issued.password,
      emailRequested: input.sendEmail,
      emailSent,
      emailError,
    });
  } catch (error) {
    if (error instanceof CredentialsError) return fail(error.message);
    throw error;
  }
});

export const issueCredentialsBatch = courseAction(
  'manage',
  issueCredentialsBatchSchema,
  async ({ input, staff }) => {
    if (!(await assertCourseRefs(input.courseId, { enrollmentIds: input.enrollmentIds }))) return fail(NOT_FOUND);
    try {
      const issued = await issueStudentPasswords(input.courseId, input.enrollmentIds, { staffId: staff.id });
      return ok({
        rows: issued.map((item) => ({
          enrollmentId: item.enrollmentId,
          studentCode: item.studentCode,
          name: item.name,
          email: item.email,
          password: item.password,
        })),
      });
    } catch (error) {
      if (error instanceof CredentialsError) return fail(error.message);
      throw error;
    }
  },
  { revalidate: false },
);
