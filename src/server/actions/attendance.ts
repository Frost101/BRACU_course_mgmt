'use server';

import { and, eq, inArray } from 'drizzle-orm';
import { lecLabels, planSchedule, type LabelledSession } from '@/components/attendance/schedule';
import { auditStmt } from '@/lib/audit';
import { getDb } from '@/lib/db';
import { attendance, classSessions, enrollments, students } from '@/lib/db/schema';
import { deleteSessionStmts } from '@/lib/db/deletes';
import {
  deleteAttendanceStmts,
  runBatch,
  upsertAttendanceStmts,
  type AttendanceCell,
  type AttendanceUpsert,
  type Stmt,
} from '@/lib/db/writes';
import { newId } from '@/lib/ids';
import { fail, ok } from '@/lib/result';
import {
  createSessionSchema,
  deleteSessionSchema,
  generateScheduleSchema,
  importAttendanceSchema,
  saveAttendanceBatchSchema,
  setSessionCountsSchema,
  updateSessionSchema,
} from '@/lib/validation/attendance';
import { courseAction } from '@/server/action-kit';
import { assertCourseRefs } from '@/server/scope';

const NOT_FOUND = 'Not found.';
const IN_LIST_LIMIT = 500;

function chunked<T>(items: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let start = 0; start < items.length; start += IN_LIST_LIMIT) out.push(items.slice(start, start + IN_LIST_LIMIT));
  return out;
}

async function loadSessions(courseId: string): Promise<LabelledSession[]> {
  return getDb()
    .select({ id: classSessions.id, date: classSessions.date, label: classSessions.label, position: classSessions.position })
    .from(classSessions)
    .where(eq(classSessions.courseId, courseId));
}

const nextPosition = (sessions: readonly LabelledSession[]) => sessions.reduce((top, s) => Math.max(top, s.position), 0) + 1;

/**
 * Lec numbers follow the dates. Given the sessions as they will be after the change, returns the
 * update statements for the existing rows whose label differs (rows in `skip` are written elsewhere).
 */
function relabelStmts(
  courseId: string,
  existing: readonly LabelledSession[],
  labels: ReadonlyMap<string, string>,
  skip: ReadonlySet<string> = new Set(),
): Stmt[] {
  const db = getDb();
  const stmts: Stmt[] = [];
  for (const row of existing) {
    const label = labels.get(row.id);
    if (label === undefined || label === row.label || skip.has(row.id)) continue;
    stmts.push(
      db
        .update(classSessions)
        .set({ label })
        .where(and(eq(classSessions.courseId, courseId), eq(classSessions.id, row.id))),
    );
  }
  return stmts;
}

export const createSession = courseAction('attendance', createSessionSchema, async ({ input, staff }) => {
  const db = getDb();
  const existing = await loadSessions(input.courseId);
  const id = newId();
  const labels = lecLabels([...existing, { id, date: input.date, position: nextPosition(existing), label: input.label }]);
  const label = labels.get(id) ?? input.label;
  await runBatch(db, [
    db.insert(classSessions).values({
      id,
      courseId: input.courseId,
      date: input.date,
      label,
      topic: input.topic,
      counts: true,
      position: nextPosition(existing),
    }),
    ...relabelStmts(input.courseId, existing, labels),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'attendance.session.create',
      summary: JSON.stringify({ label, date: input.date }),
    }),
  ]);
  return ok({ sessionId: id, label });
});

export const updateSession = courseAction('attendance', updateSessionSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, { sessionIds: [input.sessionId] }))) return fail(NOT_FOUND);
  const db = getDb();
  const existing = await loadSessions(input.courseId);
  const after = existing.map((row) => (row.id === input.sessionId ? { ...row, date: input.date, label: input.label } : row));
  const labels = lecLabels(after);
  const label = labels.get(input.sessionId) ?? input.label;
  await runBatch(db, [
    db
      .update(classSessions)
      .set({ date: input.date, label, topic: input.topic })
      .where(and(eq(classSessions.courseId, input.courseId), eq(classSessions.id, input.sessionId))),
    ...relabelStmts(input.courseId, existing, labels, new Set([input.sessionId])),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'attendance.session.update',
      summary: JSON.stringify({ label, date: input.date }),
    }),
  ]);
  return ok();
});

export const deleteSession = courseAction('attendance', deleteSessionSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, { sessionIds: [input.sessionId] }))) return fail(NOT_FOUND);
  const db = getDb();
  const [session] = await db
    .select({ label: classSessions.label, date: classSessions.date })
    .from(classSessions)
    .where(and(eq(classSessions.courseId, input.courseId), eq(classSessions.id, input.sessionId)));
  const records = await db.select({ enrollmentId: attendance.enrollmentId }).from(attendance).where(eq(attendance.sessionId, input.sessionId));
  await runBatch(db, [
    ...deleteSessionStmts(db, input.courseId, input.sessionId),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'attendance.session.delete',
      summary: JSON.stringify({ label: session?.label ?? '', date: session?.date ?? '', recordsRemoved: records.length }),
    }),
  ]);
  return ok({ removed: records.length });
});

export const setSessionCounts = courseAction('attendance', setSessionCountsSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, { sessionIds: [input.sessionId] }))) return fail(NOT_FOUND);
  const db = getDb();
  await runBatch(db, [
    db
      .update(classSessions)
      .set({ counts: input.counts })
      .where(and(eq(classSessions.courseId, input.courseId), eq(classSessions.id, input.sessionId))),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'attendance.session.counts',
      summary: JSON.stringify({ sessionId: input.sessionId, counts: input.counts }),
    }),
  ]);
  return ok();
});

export const generateSchedule = courseAction('attendance', generateScheduleSchema, async ({ input, staff }) => {
  const db = getDb();
  const existing = await loadSessions(input.courseId);
  const plan = planSchedule({ startDate: input.startDate, weekdays: input.weekdays, count: input.count, existing });
  if (plan.classes.length === 0) return fail('No new dates to add.');

  const firstPosition = nextPosition(existing);
  const rows = plan.classes.map((item, index) => ({
    id: newId(),
    courseId: input.courseId,
    date: item.date,
    label: item.label,
    topic: null,
    counts: true,
    position: firstPosition + index,
  }));
  // The plan already numbered the new classes by date; this also renumbers the old ones around them.
  const labels = lecLabels([...existing, ...rows]);
  const finalRows = rows.map((row) => ({ ...row, label: labels.get(row.id) ?? row.label }));
  await runBatch(db, [
    db.insert(classSessions).values(finalRows),
    ...relabelStmts(input.courseId, existing, labels),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'attendance.schedule.generate',
      summary: JSON.stringify({
        created: rows.length,
        first: plan.classes[0]?.date ?? null,
        last: plan.classes.at(-1)?.date ?? null,
        skipped: plan.skipped.length,
      }),
    }),
  ]);
  return ok({ created: rows.length, skipped: plan.skipped.length });
});

type Cell = { sessionId: string; enrollmentId: string };
const cellKey = (cell: Cell) => `${cell.sessionId}:${cell.enrollmentId}`;

/** Autosave for the take page and the grid. Never revalidates: the client keeps its own state. */
export const saveAttendanceBatch = courseAction(
  'attendance',
  saveAttendanceBatchSchema,
  async ({ input, staff, settings }) => {
    // Last write wins when the same cell appears twice.
    const latest = new Map<string, { sessionId: string; enrollmentId: string; statusKey: string | null }>();
    for (const change of input.changes) latest.set(cellKey(change), change);
    const changes = [...latest.values()];
    if (changes.length === 0) return ok({ saved: 0 });

    const validKeys = new Set(settings.attendance.statuses.map((status) => status.key));
    if (changes.some((change) => change.statusKey !== null && !validKeys.has(change.statusKey))) {
      return fail('Unknown attendance status.');
    }

    const sessionIds = [...new Set(changes.map((change) => change.sessionId))];
    const enrollmentIds = [...new Set(changes.map((change) => change.enrollmentId))];
    if (!(await assertCourseRefs(input.courseId, { sessionIds, enrollmentIds }))) return fail(NOT_FOUND);

    const db = getDb();
    // Old values first, so the audit row can say what changed.
    const oldByCell = new Map<string, string>();
    for (const sessionChunk of chunked(sessionIds)) {
      for (const enrollmentChunk of chunked(enrollmentIds)) {
        const rows = await db
          .select({ sessionId: attendance.sessionId, enrollmentId: attendance.enrollmentId, statusKey: attendance.statusKey })
          .from(attendance)
          .where(and(inArray(attendance.sessionId, sessionChunk), inArray(attendance.enrollmentId, enrollmentChunk)));
        for (const row of rows) oldByCell.set(cellKey(row), row.statusKey);
      }
    }

    const changed = changes.filter((change) => (oldByCell.get(cellKey(change)) ?? null) !== change.statusKey);
    if (changed.length === 0) return ok({ saved: changes.length });

    const upserts: AttendanceUpsert[] = [];
    const removals: AttendanceCell[] = [];
    for (const change of changed) {
      if (change.statusKey === null) removals.push({ sessionId: change.sessionId, enrollmentId: change.enrollmentId });
      else upserts.push({ sessionId: change.sessionId, enrollmentId: change.enrollmentId, statusKey: change.statusKey, updatedBy: staff.id });
    }

    const labelById = new Map<string, string>();
    for (const part of chunked(sessionIds)) {
      const rows = await db
        .select({ id: classSessions.id, label: classSessions.label })
        .from(classSessions)
        .where(and(eq(classSessions.courseId, input.courseId), inArray(classSessions.id, part)));
      for (const row of rows) labelById.set(row.id, row.label);
    }
    const codeByEnrollment = new Map<string, string>();
    for (const part of chunked(enrollmentIds)) {
      const rows = await db
        .select({ id: enrollments.id, code: students.studentCode })
        .from(enrollments)
        .innerJoin(students, eq(students.id, enrollments.studentId))
        .where(and(eq(enrollments.courseId, input.courseId), inArray(enrollments.id, part)));
      for (const row of rows) codeByEnrollment.set(row.id, row.code);
    }

    const summary = changed.map((change) => ({
      ref: labelById.get(change.sessionId) ?? change.sessionId,
      student: codeByEnrollment.get(change.enrollmentId) ?? change.enrollmentId,
      from: oldByCell.get(cellKey(change)) ?? null,
      to: change.statusKey,
    }));

    const statements: Stmt[] = [
      ...upsertAttendanceStmts(db, upserts, new Date()),
      ...deleteAttendanceStmts(db, removals),
      auditStmt(db, {
        courseId: input.courseId,
        actorType: 'staff',
        actorId: staff.id,
        action: 'attendance.save',
        summary: JSON.stringify(summary),
      }),
    ];
    await runBatch(db, statements);
    return ok({ saved: changes.length });
  },
  { revalidate: false },
);

/**
 * Brings in attendance from the old sheet. Columns with a null sessionId become new classes; the
 * others add marks to that class. Marks that already exist are kept unless `overwrite` is true.
 * Everything, including Lec renumbering, commits in one batch.
 */
export const importAttendance = courseAction('attendance', importAttendanceSchema, async ({ input, staff, settings }) => {
  const validKeys = new Set(settings.attendance.statuses.map((status) => status.key));
  for (const column of input.columns) {
    if (column.cells.some((cell) => !validKeys.has(cell.statusKey))) return fail('Unknown attendance status.');
  }

  const sessionIds = [...new Set(input.columns.flatMap((column) => (column.sessionId === null ? [] : [column.sessionId])))];
  const enrollmentIds = [...new Set(input.columns.flatMap((column) => column.cells.map((cell) => cell.enrollmentId)))];
  if (!(await assertCourseRefs(input.courseId, { sessionIds, enrollmentIds }))) return fail(NOT_FOUND);

  const db = getDb();
  const existingSessions = await loadSessions(input.courseId);

  const existingMarks = new Map<string, string>();
  for (const part of chunked(sessionIds)) {
    const rows = await db
      .select({ sessionId: attendance.sessionId, enrollmentId: attendance.enrollmentId, statusKey: attendance.statusKey })
      .from(attendance)
      .where(inArray(attendance.sessionId, part));
    for (const row of rows) existingMarks.set(cellKey(row), row.statusKey);
  }

  // New classes go after the current last position, in sheet order.
  let position = nextPosition(existingSessions);
  const newSessions = [];
  const targets: string[] = [];
  for (const column of input.columns) {
    if (column.sessionId !== null) {
      targets.push(column.sessionId);
      continue;
    }
    const row = { id: newId(), courseId: input.courseId, date: column.date, label: column.label, topic: null, counts: true, position };
    position += 1;
    newSessions.push(row);
    targets.push(row.id);
  }
  const labels = lecLabels([...existingSessions, ...newSessions]);
  const newRows = newSessions.map((row) => ({ ...row, label: labels.get(row.id) ?? row.label }));

  // The last column wins when two columns point at the same class and student.
  const wanted = new Map<string, AttendanceUpsert>();
  input.columns.forEach((column, index) => {
    const sessionId = targets[index];
    if (sessionId === undefined) return;
    for (const cell of column.cells) {
      wanted.set(cellKey({ sessionId, enrollmentId: cell.enrollmentId }), {
        sessionId,
        enrollmentId: cell.enrollmentId,
        statusKey: cell.statusKey,
        updatedBy: staff.id,
      });
    }
  });
  const upserts: AttendanceUpsert[] = [];
  let kept = 0;
  for (const [key, row] of wanted) {
    const current = existingMarks.get(key);
    if (current !== undefined && (!input.overwrite || current === row.statusKey)) kept += 1;
    else upserts.push(row);
  }

  const counts = { created: newRows.length, reused: sessionIds.length, written: upserts.length, kept };
  if (counts.created === 0 && counts.written === 0) return ok(counts);

  await runBatch(db, [
    ...(newRows.length > 0 ? [db.insert(classSessions).values(newRows)] : []),
    ...relabelStmts(input.courseId, existingSessions, labels),
    ...upsertAttendanceStmts(db, upserts, new Date()),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'attendance.import',
      summary: JSON.stringify({ ...counts, overwrite: input.overwrite }),
    }),
  ]);
  return ok(counts);
});
