import 'server-only';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { auditStmt } from '@/lib/audit';
import { getDb, type Db } from '@/lib/db';
import { attendance, classSessions, courses, enrollments, students } from '@/lib/db/schema';
import { runBatch, upsertAttendanceStmts, type AttendanceUpsert, type Stmt } from '@/lib/db/writes';
import { newId } from '@/lib/ids';
import { MAX_STRING_LENGTH } from '@/lib/snapshot';
import { isValidEmail, normalizeEmail, normalizeStudentCode } from '@/lib/students';
import { parseCourseSettings } from '@/lib/settings/course-settings';

export type RosterInputRow = { studentCode: string; name: string; email: string | null; serial: number | null };

export type RosterPreviewRow = {
  index: number;
  studentCode: string | null;
  name: string;
  email: string | null;
  serial: number | null;
  status: 'new' | 'enroll' | 'update' | 'unchanged' | 'error';
  message?: string;
  warnings: string[];
  changes?: { name?: [string, string]; email?: [string | null, string | null] };
};

export type RosterPreview = { rows: RosterPreviewRow[]; counts: Record<RosterPreviewRow['status'], number> };

export type RosterApplyOptions = { pastSessionsStatusKey: string | null; updateExisting: boolean };

/** added: new students (also enrolled). enrolled: existing students newly enrolled. updated: student records changed. skipped: rows with no write. */
export type RosterApplyResult = { added: number; enrolled: number; updated: number; skipped: number };

type Actor = { staffId: string | null };

const IN_LIST_LIMIT = 500;
const CODE_PATTERN = /^[A-Z0-9][A-Z0-9._-]{0,31}$/;

type KnownStudent = { id: string; studentCode: string; name: string; email: string | null };

/** A preview row plus what applyRoster needs. Never leaves this module. */
type PlanRow = RosterPreviewRow & {
  existing: KnownStudent | null;
  /** The email that may be written: null when blank, invalid or owned by another student. */
  effectiveEmail: string | null;
  enrollmentExists: boolean;
};

function chunks<T>(values: readonly T[]): T[][] {
  const parts: T[][] = [];
  for (let start = 0; start < values.length; start += IN_LIST_LIMIT) parts.push(values.slice(start, start + IN_LIST_LIMIT));
  return parts;
}

async function studentsBy(db: Db, column: 'code' | 'email', values: string[]): Promise<KnownStudent[]> {
  const found: KnownStudent[] = [];
  for (const part of chunks([...new Set(values)])) {
    const rows = await db
      .select({ id: students.id, studentCode: students.studentCode, name: students.name, email: students.email })
      .from(students)
      .where(inArray(column === 'code' ? students.studentCode : students.email, part));
    found.push(...rows);
  }
  return found;
}

async function enrolledStudentIds(db: Db, courseId: string): Promise<Set<string>> {
  const rows = await db.select({ studentId: enrollments.studentId }).from(enrollments).where(eq(enrollments.courseId, courseId));
  return new Set(rows.map((r) => r.studentId));
}

type Draft = { row: PlanRow; code: string | null; email: string | null };

function blankRow(index: number, input: RosterInputRow): PlanRow {
  return {
    index,
    studentCode: null,
    name: input.name.trim(),
    email: null,
    serial: null,
    status: 'new',
    warnings: [],
    existing: null,
    effectiveEmail: null,
    enrollmentExists: false,
  };
}

function validateShape(input: RosterInputRow, draft: Draft): string | null {
  const { row } = draft;
  const code = normalizeStudentCode(input.studentCode);
  if (code === null) return 'Student ID is missing.';
  if (!CODE_PATTERN.test(code)) return `Student ID "${input.studentCode.trim().slice(0, 40)}" is not valid.`;
  draft.code = code;
  row.studentCode = code;

  const email = normalizeEmail(input.email);
  row.email = email;
  if (email !== null && !isValidEmail(email)) return `Email "${email.slice(0, 60)}" is not valid.`;
  draft.email = email;

  if (row.name.length > MAX_STRING_LENGTH) return 'Name is too long.';
  const serial = input.serial;
  if (serial !== null) {
    if (Number.isInteger(serial) && serial >= 0 && serial <= 1_000_000) row.serial = serial;
    else row.warnings.push('Serial ignored because it is not a whole number.');
  }
  return null;
}

async function planRoster(courseId: string, input: readonly RosterInputRow[]): Promise<PlanRow[]> {
  const db = getDb();
  const drafts: Draft[] = input.map((raw, index) => {
    const draft: Draft = { row: blankRow(index, raw), code: null, email: null };
    const message = validateShape(raw, draft);
    if (message !== null) {
      draft.row.status = 'error';
      draft.row.message = message;
    }
    return draft;
  });

  const codes = drafts.flatMap((d) => (d.code === null ? [] : [d.code]));
  const emails = drafts.flatMap((d) => (d.email === null || d.row.status === 'error' ? [] : [d.email]));
  const [byCode, byEmail, enrolled] = await Promise.all([
    studentsBy(db, 'code', codes),
    studentsBy(db, 'email', emails),
    enrolledStudentIds(db, courseId),
  ]);
  const codeMap = new Map(byCode.map((s) => [s.studentCode, s]));
  const emailMap = new Map(byEmail.flatMap((s) => (s.email === null ? [] : [[s.email, s] as const])));

  const seenCodes = new Map<string, number>();
  const seenEmails = new Map<string, number>();
  for (const draft of drafts) {
    const { row } = draft;
    if (row.status !== 'error' && draft.code !== null) {
      const firstCode = seenCodes.get(draft.code);
      const firstEmail = draft.email === null ? undefined : seenEmails.get(draft.email);
      if (firstCode !== undefined) {
        row.status = 'error';
        row.message = `Duplicate student ID, already in row ${firstCode + 1}.`;
      } else if (firstEmail !== undefined) {
        row.status = 'error';
        row.message = `Duplicate email, already in row ${firstEmail + 1}.`;
      }
    }
    if (row.status === 'error' || draft.code === null) continue;
    seenCodes.set(draft.code, row.index);
    if (draft.email !== null) seenEmails.set(draft.email, row.index);

    const existing = codeMap.get(draft.code) ?? null;
    row.existing = existing;
    const owner = draft.email === null ? undefined : emailMap.get(draft.email);
    const conflict = owner !== undefined && owner.studentCode !== draft.code;
    if (conflict) row.warnings.push(`Email already used by student ${owner.studentCode}`);
    row.effectiveEmail = conflict ? null : draft.email;

    if (existing === null) {
      if (row.name === '') {
        row.status = 'error';
        row.message = 'Name is missing.';
      }
      continue;
    }

    row.enrollmentExists = enrolled.has(existing.id);
    const changes: NonNullable<RosterPreviewRow['changes']> = {};
    if (row.name !== '' && row.name !== existing.name) changes.name = [existing.name, row.name];
    if (row.effectiveEmail !== null && row.effectiveEmail !== existing.email) changes.email = [existing.email, row.effectiveEmail];
    if (changes.name !== undefined || changes.email !== undefined) row.changes = changes;
    row.status = !row.enrollmentExists ? 'enroll' : row.changes ? 'update' : 'unchanged';
  }
  return drafts.map((d) => d.row);
}

function countStatuses(rows: readonly RosterPreviewRow[]): RosterPreview['counts'] {
  const counts: RosterPreview['counts'] = { new: 0, enroll: 0, update: 0, unchanged: 0, error: 0 };
  for (const row of rows) counts[row.status] += 1;
  return counts;
}

function toPreviewRow(plan: PlanRow): RosterPreviewRow {
  const { existing: _existing, effectiveEmail: _effective, enrollmentExists: _enrolled, ...row } = plan;
  return row;
}

/** Dry run. Nothing is written. */
export async function previewRoster(courseId: string, rows: readonly RosterInputRow[]): Promise<RosterPreview> {
  const plan = (await planRoster(courseId, rows)).map(toPreviewRow);
  return { rows: plan, counts: countStatuses(plan) };
}

async function heldSessionIds(db: Db, courseId: string): Promise<string[]> {
  const rows = await db
    .selectDistinct({ id: attendance.sessionId })
    .from(attendance)
    .where(inArray(attendance.sessionId, db.select({ id: classSessions.id }).from(classSessions).where(eq(classSessions.courseId, courseId))));
  return rows.map((r) => r.id);
}

/**
 * Recomputes the preview on the server, so the client never decides what is written.
 * Error rows are skipped. Existing students change only when updateExisting is true.
 */
export async function applyRoster(
  courseId: string,
  rows: readonly RosterInputRow[],
  actor: Actor,
  options: RosterApplyOptions,
): Promise<RosterApplyResult> {
  const db = getDb();
  const [course] = await db.select({ settings: courses.settings }).from(courses).where(eq(courses.id, courseId));
  if (!course) throw new Error('Course not found');
  const settings = parseCourseSettings(course.settings);
  const statusKey =
    options.pastSessionsStatusKey !== null && settings.attendance.statuses.some((s) => s.key === options.pastSessionsStatusKey)
      ? options.pastSessionsStatusKey
      : null;

  const plan = await planRoster(courseId, rows);
  const [maxRow] = await db
    .select({ max: sql<number | null>`max(${enrollments.serial})` })
    .from(enrollments)
    .where(eq(enrollments.courseId, courseId));
  const held = statusKey === null ? [] : await heldSessionIds(db, courseId);

  const now = new Date();
  const studentRows: Array<typeof students.$inferInsert> = [];
  const enrollmentRows: Array<typeof enrollments.$inferInsert> = [];
  const updates: Stmt[] = [];
  const attendanceRows: AttendanceUpsert[] = [];
  let added = 0;
  let enrolled = 0;
  let updated = 0;
  let skipped = 0;

  const toEnroll = plan.filter((p) => p.status === 'new' || p.status === 'enroll');
  let nextSerial = Math.max(maxRow?.max ?? 0, ...toEnroll.map((p) => p.serial ?? 0));

  for (const row of plan) {
    if (row.status === 'error' || row.status === 'unchanged' || row.studentCode === null) {
      skipped += 1;
      continue;
    }
    let studentId: string;
    if (row.existing === null) {
      studentId = newId();
      studentRows.push({ id: studentId, studentCode: row.studentCode, name: row.name, email: row.effectiveEmail, createdAt: now });
      added += 1;
    } else {
      studentId = row.existing.id;
      if (options.updateExisting && row.changes) {
        updates.push(
          db
            .update(students)
            .set({ ...(row.changes.name ? { name: row.changes.name[1] } : {}), ...(row.changes.email ? { email: row.changes.email[1] } : {}) })
            .where(eq(students.id, studentId)),
        );
        updated += 1;
      } else if (row.status === 'update') {
        skipped += 1;
      }
      if (row.status === 'enroll') enrolled += 1;
    }
    if (row.status === 'new' || row.status === 'enroll') {
      const serial = row.serial ?? ++nextSerial;
      const enrollmentId = newId();
      enrollmentRows.push({ id: enrollmentId, courseId, studentId, serial, createdAt: now });
      if (statusKey !== null) {
        for (const sessionId of held) attendanceRows.push({ sessionId, enrollmentId, statusKey, updatedBy: actor.staffId });
      }
    }
  }

  if (studentRows.length + enrollmentRows.length + updates.length === 0) return { added, enrolled, updated, skipped };

  const stmts: Stmt[] = [];
  for (const part of chunks(studentRows)) stmts.push(db.insert(students).values(part));
  stmts.push(...updates);
  for (const part of chunks(enrollmentRows)) stmts.push(db.insert(enrollments).values(part));
  stmts.push(...upsertAttendanceStmts(db, attendanceRows, now));
  stmts.push(
    auditStmt(db, {
      courseId,
      actorType: actor.staffId === null ? 'system' : 'staff',
      actorId: actor.staffId,
      action: 'roster.import',
      summary: JSON.stringify({ added, enrolled, updated, skipped, pastSessionsStatusKey: statusKey, pastSessions: held.length }),
    }),
  );
  await runBatch(db, stmts);
  return { added, enrolled, updated, skipped };
}
