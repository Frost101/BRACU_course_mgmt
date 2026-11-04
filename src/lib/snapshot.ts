import { z } from 'zod';
import { parseCourseSettings, type CourseSettings } from './settings/course-settings';

export const MAX_COURSES = 50;
export const MAX_STUDENTS = 3000;
/** Applies to marks and to attendance rows, each counted per course. */
export const MAX_DATA_ROWS = 200_000;
export const MAX_STRING_LENGTH = 500;
export const MAX_LINK_LENGTH = 2000;
export const MAX_COMPONENTS = 100;
export const MAX_ITEMS = 1000;
export const MAX_SESSIONS = 1000;
export const MAX_ADJUSTMENTS = 50_000;
export const MAX_INTEGRITY_CASES = 50_000;

const text = z.string().max(MAX_STRING_LENGTH);
const name = z.string().trim().min(1).max(MAX_STRING_LENGTH);
const key = z.string().min(1).max(64);
const nullableText = text.nullable();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const score = z.number().finite().min(0).max(100_000);
const points = z.number().finite().min(-100_000).max(100_000);

const courseInfoSchema = z.object({
  code: name,
  title: name,
  section: text,
  semester: name,
  department: text,
  facultyName: text,
});

const componentSchema = z.object({
  key,
  name,
  weight: z.number().finite().min(0).max(1000),
  aggregation: z.enum(['sum', 'average', 'best_n']),
  bestN: z.number().int().min(1).max(1000).nullable(),
  capAtWeight: z.boolean(),
  decimals: z.number().int().min(0).max(6).nullable(),
  position: z.number().int().min(0),
});

const itemSchema = z.object({
  key,
  componentKey: key,
  name,
  maxMarks: z.number().finite().min(0).max(100_000),
  kind: z.enum(['regular', 'bonus']),
  coTag: nullableText,
  date: isoDate.nullable(),
  published: z.boolean(),
  position: z.number().int().min(0),
});

const sessionSchema = z.object({
  key,
  date: isoDate,
  label: name,
  topic: nullableText,
  counts: z.boolean(),
  position: z.number().int().min(0),
});

const studentSchema = z.object({
  key,
  studentCode: name,
  name,
  email: nullableText,
});

const enrollmentSchema = z.object({
  key,
  studentKey: key,
  serial: z.number().int().min(0).nullable(),
  status: z.enum(['active', 'withdrawn']),
  specialGrade: z.enum(['I', 'P']).nullable(),
  note: nullableText,
});

const markSchema = z.object({ itemKey: key, enrollmentKey: key, score });
const attendanceSchema = z.object({ sessionKey: key, enrollmentKey: key, statusKey: z.string().min(1).max(64) });

const adjustmentSchema = z.object({
  key,
  enrollmentKey: key,
  componentKey: key.nullable(),
  points,
  reason: text,
  visibleToStudent: z.boolean(),
  caseKey: key.optional(),
});

const integrityCaseSchema = z.object({
  key,
  enrollmentKey: key,
  itemKey: key.nullable(),
  title: name,
  similarity: z.number().finite().min(0).max(100).nullable(),
  aiPercent: z.number().finite().min(0).max(100).nullable(),
  link: z.string().max(MAX_LINK_LENGTH).nullable(),
  status: z.enum(['open', 'penalized', 'cleared']),
  penaltyPoints: z.number().finite().min(0).max(100_000).nullable(),
  penaltyComponentKey: key.nullable(),
  note: nullableText,
});

/** Settings are repaired rather than rejected, so an old backup with a gap still restores. */
const settingsSchema = z.record(z.string(), z.unknown()).transform((raw): CourseSettings => parseCourseSettings(raw));

function addIssue(ctx: z.RefinementCtx, path: Array<string | number>, message: string) {
  ctx.addIssue({ code: 'custom', message, path });
}

/** Flags every repeated value of one property and returns the set of values seen. */
function checkUnique(ctx: z.RefinementCtx, field: string, prop: string, values: string[]) {
  const seen = new Set<string>();
  values.forEach((value, index) => {
    if (seen.has(value)) addIssue(ctx, [field, index, prop], `Duplicate ${prop} in ${field}.`);
    seen.add(value);
  });
  return seen;
}

function checkUniquePairs(ctx: z.RefinementCtx, field: string, pairs: Array<[string, string]>) {
  const seen = new Set<string>();
  pairs.forEach(([first, second], index) => {
    const id = `${first}\u0000${second}`;
    if (seen.has(id)) addIssue(ctx, [field, index], `Duplicate row in ${field}.`);
    seen.add(id);
  });
}

function checkRefs(ctx: z.RefinementCtx, field: string, prop: string, refs: Array<string | null | undefined>, known: Set<string>) {
  refs.forEach((ref, index) => {
    if (ref !== null && ref !== undefined && !known.has(ref)) addIssue(ctx, [field, index, prop], `Unknown ${prop}.`);
  });
}

const courseObject = z.object({
  version: z.literal(1),
  kind: z.literal('course').optional(),
  exportedAt: z.number().int().optional(),
  course: courseInfoSchema,
  settings: settingsSchema,
  components: z.array(componentSchema).max(MAX_COMPONENTS),
  items: z.array(itemSchema).max(MAX_ITEMS),
  sessions: z.array(sessionSchema).max(MAX_SESSIONS),
  students: z.array(studentSchema).max(MAX_STUDENTS),
  enrollments: z.array(enrollmentSchema).max(MAX_STUDENTS),
  marks: z.array(markSchema).max(MAX_DATA_ROWS),
  attendance: z.array(attendanceSchema).max(MAX_DATA_ROWS),
  adjustments: z.array(adjustmentSchema).max(MAX_ADJUSTMENTS),
  integrityCases: z.array(integrityCaseSchema).max(MAX_INTEGRITY_CASES),
});

/** Cross checks: unique local keys and every reference points at something in the same file. */
export const courseSnapshotSchema = courseObject.superRefine((s, ctx) => {
  const componentKeys = checkUnique(ctx, 'components', 'key', s.components.map((c) => c.key));
  const itemKeys = checkUnique(ctx, 'items', 'key', s.items.map((i) => i.key));
  const sessionKeys = checkUnique(ctx, 'sessions', 'key', s.sessions.map((x) => x.key));
  const studentKeys = checkUnique(ctx, 'students', 'key', s.students.map((x) => x.key));
  const enrollmentKeys = checkUnique(ctx, 'enrollments', 'key', s.enrollments.map((e) => e.key));
  checkUnique(ctx, 'adjustments', 'key', s.adjustments.map((a) => a.key));
  const caseKeys = checkUnique(ctx, 'integrityCases', 'key', s.integrityCases.map((c) => c.key));

  checkRefs(ctx, 'items', 'componentKey', s.items.map((i) => i.componentKey), componentKeys);
  checkRefs(ctx, 'enrollments', 'studentKey', s.enrollments.map((e) => e.studentKey), studentKeys);
  checkRefs(ctx, 'marks', 'itemKey', s.marks.map((m) => m.itemKey), itemKeys);
  checkRefs(ctx, 'marks', 'enrollmentKey', s.marks.map((m) => m.enrollmentKey), enrollmentKeys);
  checkRefs(ctx, 'attendance', 'sessionKey', s.attendance.map((a) => a.sessionKey), sessionKeys);
  checkRefs(ctx, 'attendance', 'enrollmentKey', s.attendance.map((a) => a.enrollmentKey), enrollmentKeys);
  checkRefs(ctx, 'adjustments', 'enrollmentKey', s.adjustments.map((a) => a.enrollmentKey), enrollmentKeys);
  checkRefs(ctx, 'adjustments', 'componentKey', s.adjustments.map((a) => a.componentKey), componentKeys);
  checkRefs(ctx, 'adjustments', 'caseKey', s.adjustments.map((a) => a.caseKey), caseKeys);
  checkRefs(ctx, 'integrityCases', 'enrollmentKey', s.integrityCases.map((c) => c.enrollmentKey), enrollmentKeys);
  checkRefs(ctx, 'integrityCases', 'itemKey', s.integrityCases.map((c) => c.itemKey), itemKeys);
  checkRefs(ctx, 'integrityCases', 'penaltyComponentKey', s.integrityCases.map((c) => c.penaltyComponentKey), componentKeys);

  const statusKeys = new Set(s.settings.attendance.statuses.map((st) => st.key));
  checkRefs(ctx, 'attendance', 'statusKey', s.attendance.map((a) => a.statusKey), statusKeys);

  checkUniquePairs(ctx, 'marks', s.marks.map((m): [string, string] => [m.itemKey, m.enrollmentKey]));
  checkUniquePairs(ctx, 'attendance', s.attendance.map((a): [string, string] => [a.sessionKey, a.enrollmentKey]));
  checkUnique(ctx, 'enrollments', 'studentKey', s.enrollments.map((e) => e.studentKey));
  checkUnique(ctx, 'students', 'studentCode', s.students.map((x) => x.studentCode));
});

export type CourseSnapshot = z.output<typeof courseSnapshotSchema>;

export const fullBackupSchema = z.object({
  version: z.literal(1),
  kind: z.literal('full'),
  exportedAt: z.number().int(),
  courses: z.array(courseSnapshotSchema).max(MAX_COURSES),
});

export type FullBackup = z.output<typeof fullBackupSchema>;
