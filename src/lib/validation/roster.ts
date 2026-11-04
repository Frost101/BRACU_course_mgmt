import { z } from 'zod';

// Client-safe: the same schemas validate forms in the browser and inputs in the actions.

export const MAX_IMPORT_ROWS = 1000;
export const MAX_CREDENTIAL_CHUNK = 10;

const idText = z.string().min(1).max(64);
const courseId = idText;
const enrollmentId = idText;

const studentCode = z.string().trim().min(1, 'Enter the student ID.').max(32, 'That ID is too long.');
const personName = z.string().trim().min(1, 'Enter a name.').max(200, 'That name is too long.');
const emailText = z.string().trim().max(254, 'That email is too long.');
const serial = z.number().finite('Enter a whole number.').min(0, 'Enter a whole number.').max(1_000_000, 'That number is too large.').nullable();

export const addStudentSchema = z.object({
  courseId,
  studentCode,
  name: personName,
  email: emailText,
  serial,
});

export const updateStudentSchema = z.object({
  courseId,
  enrollmentId,
  name: personName,
  email: emailText,
  serial,
  note: z.string().trim().max(1000, 'That note is too long.'),
});

export const setEnrollmentStatusSchema = z.object({
  courseId,
  enrollmentIds: z.array(enrollmentId).min(1).max(MAX_IMPORT_ROWS),
  status: z.enum(['active', 'withdrawn']),
});

export const removeEnrollmentSchema = z.object({ courseId, enrollmentId });

export const rosterRowSchema = z.object({
  studentCode: z.string().max(64),
  name: z.string().max(300),
  email: z.string().max(300).nullable(),
  serial: z.number().finite().nullable(),
});

export const previewRosterImportSchema = z.object({
  courseId,
  rows: z.array(rosterRowSchema).min(1, 'Paste at least one student.').max(MAX_IMPORT_ROWS, `Import at most ${MAX_IMPORT_ROWS} students at a time.`),
});

export const applyRosterImportSchema = z.object({
  courseId,
  rows: z.array(rosterRowSchema).min(1, 'Paste at least one student.').max(MAX_IMPORT_ROWS, `Import at most ${MAX_IMPORT_ROWS} students at a time.`),
  updateExisting: z.boolean(),
  pastSessionsStatusKey: z.string().min(1).max(32).nullable(),
});

export const resetStudentPasswordSchema = z.object({ courseId, enrollmentId, sendEmail: z.boolean() });

export const issueCredentialsBatchSchema = z.object({
  courseId,
  enrollmentIds: z.array(enrollmentId).min(1).max(MAX_CREDENTIAL_CHUNK),
});

export type AddStudentInput = z.input<typeof addStudentSchema>;
export type UpdateStudentInput = z.input<typeof updateStudentSchema>;
export type SetEnrollmentStatusInput = z.input<typeof setEnrollmentStatusSchema>;
export type RemoveEnrollmentInput = z.input<typeof removeEnrollmentSchema>;
export type RosterRowInput = z.input<typeof rosterRowSchema>;
export type PreviewRosterImportInput = z.input<typeof previewRosterImportSchema>;
export type ApplyRosterImportInput = z.input<typeof applyRosterImportSchema>;
export type ResetStudentPasswordInput = z.input<typeof resetStudentPasswordSchema>;
export type IssueCredentialsBatchInput = z.input<typeof issueCredentialsBatchSchema>;
