// Client-safe: shared by the settings forms and the settings actions.
import { z } from 'zod';
import { courseInfoSchema } from '@/lib/validation/courses';

const idText = z.string().min(1).max(64);
const courseId = idText;
const MAX_PASSWORD_INPUT = 1024;

// ---- Course settings ----

export const updateCourseInfoSchema = courseInfoSchema.extend({ courseId });

// The section values are validated in the action with the shared section schemas, so the
// error paths stay precise (statuses.1.code) and can be shown next to the right field.
export const saveAttendanceSettingsSchema = z.object({ courseId, attendance: z.unknown() });
export const saveGradingSettingsSchema = z.object({ courseId, grading: z.unknown() });

export const removeAttendanceStatusSchema = z.object({
  courseId,
  key: z.string().min(1).max(40),
  replacementKey: z.string().min(1).max(40).nullable(),
});

export const courseIdSchema = z.object({ courseId });

export const deleteCourseSchema = z.object({ courseId, confirmCode: z.string().max(100) });

// ---- Staff ----

const personName = z.string().trim().min(1, 'Enter a name.').max(200, 'Use at most 200 characters.');
const emailText = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Enter an email.')
  .max(254, 'That email is too long.')
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a valid email.');

export const createAssistantSchema = z.object({
  name: personName,
  email: emailText,
  sendEmail: z.boolean(),
});

export const assignmentSchema = z.object({
  courseId,
  attendance: z.boolean(),
  marks: z.boolean(),
});

export const setAssistantCoursesSchema = z.object({
  staffId: idText,
  assignments: z.array(assignmentSchema).max(500),
});

export const staffIdSchema = z.object({ staffId: idText });

export const setStaffActiveSchema = z.object({ staffId: idText, active: z.boolean() });

// ---- Account ----

export const updateProfileNameSchema = z.object({ name: personName });

export const changeEmailSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.').max(MAX_PASSWORD_INPUT),
  newEmail: emailText,
});

export const sendTestEmailSchema = z.object({});

// ---- Helpers ----

export type IssueSummary = { message: string; fieldErrors: Record<string, string> };

/** First message per path, keyed like 'statuses.1.code'. The message is the generic form-level line. */
export function summarizeIssues(error: z.ZodError): IssueSummary {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const path = issue.path.map(String).join('.');
    if (!(path in fieldErrors)) fieldErrors[path] = issue.message;
  }
  return { message: 'Check the highlighted fields.', fieldErrors };
}

/** Parses a comma, space or semicolon separated list of numbers. Returns null when any part is not a number. */
export function parseNumberList(text: string): number[] | null {
  const parts = text
    .split(/[\s,;]+/)
    .map((part) => part.trim())
    .filter((part) => part !== '');
  const numbers: number[] = [];
  for (const part of parts) {
    if (!/^\d+(\.\d+)?$/.test(part)) return null;
    numbers.push(Number(part));
  }
  return numbers;
}

/** Parses a typed number. Blank and anything else that is not a plain decimal gives null. */
export function parseDecimal(text: string): number | null {
  const trimmed = text.trim();
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return null;
  return Number(trimmed);
}

const SEMESTER = /^(Spring|Summer|Fall)\s+(\d{4})$/;

/** 'Fall 2026' gives { season: 'Fall', year: '2026' }. Anything else falls back to the given defaults. */
export function splitSemester(semester: string, fallbackYear: string): { season: 'Spring' | 'Summer' | 'Fall'; year: string } {
  const match = SEMESTER.exec(semester.trim());
  const season = match?.[1];
  if (match && (season === 'Spring' || season === 'Summer' || season === 'Fall')) {
    return { season, year: match[2] ?? fallbackYear };
  }
  return { season: 'Fall', year: fallbackYear };
}
