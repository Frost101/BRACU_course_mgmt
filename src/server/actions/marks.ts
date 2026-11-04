'use server';

import { and, eq, inArray } from 'drizzle-orm';
import { bandFor, computeAttendance } from '@/lib/attendance';
import { getDb } from '@/lib/db';
import { enrollments, items, marks, students } from '@/lib/db/schema';
import {
  deleteMarksStmts,
  runBatch,
  upsertMarksStmts,
  type MarkCell,
  type MarkUpsert,
  type Stmt,
} from '@/lib/db/writes';
import { auditStmt } from '@/lib/audit';
import { fmt } from '@/lib/format';
import { fail, ok } from '@/lib/result';
import {
  fillBonusFromAttendanceSchema,
  saveMarksBatchSchema,
  setItemPublishedFromGridSchema,
  type MarkCellFailure,
} from '@/lib/validation/marks';
import { courseAction } from '@/server/action-kit';
import { loadCourseBundle } from '@/server/queries/course-bundle';
import { assertCourseRefs } from '@/server/scope';

const NOT_FOUND = 'Not found.';
const MAX_AUDIT_CELLS = 1000;
const CHUNK = 500;

type AuditCell = { ref: string; student: string; from: number | null; to: number | null };

function hasAtMostTwoDecimals(value: number): boolean {
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}

function cellKey(itemId: string, enrollmentId: string): string {
  return `${itemId}|${enrollmentId}`;
}

function chunked<T>(list: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let start = 0; start < list.length; start += CHUNK) out.push(list.slice(start, start + CHUNK));
  return out;
}

/** Keeps the audit row small for very large pastes: the first cells, then a count of the rest. */
function auditSummary(cells: readonly AuditCell[]): string {
  if (cells.length <= MAX_AUDIT_CELLS) return JSON.stringify(cells);
  const rest = cells.length - MAX_AUDIT_CELLS;
  return JSON.stringify([
    ...cells.slice(0, MAX_AUDIT_CELLS),
    { ref: 'more cells', student: String(rest), from: null, to: null },
  ]);
}

/** Existing scores for the given items, read before any write so the audit row can show old values. */
async function readScores(itemIds: readonly string[]): Promise<Map<string, number>> {
  const db = getDb();
  const scores = new Map<string, number>();
  for (const part of chunked(itemIds)) {
    const rows = await db
      .select({ itemId: marks.itemId, enrollmentId: marks.enrollmentId, score: marks.score })
      .from(marks)
      .where(inArray(marks.itemId, part));
    for (const row of rows) scores.set(cellKey(row.itemId, row.enrollmentId), row.score);
  }
  return scores;
}

export const saveMarksBatch = courseAction(
  'marks',
  saveMarksBatchSchema,
  async ({ input, staff }) => {
    // The last change to a cell wins.
    const latest = new Map<string, { itemId: string; enrollmentId: string; score: number | null }>();
    for (const change of input.changes) latest.set(cellKey(change.itemId, change.enrollmentId), change);
    const changes = [...latest.values()];
    if (changes.length === 0) return ok({ saved: 0, failed: [] as MarkCellFailure[] });

    const itemIds = [...new Set(changes.map((change) => change.itemId))];
    const enrollmentIds = [...new Set(changes.map((change) => change.enrollmentId))];
    if (!(await assertCourseRefs(input.courseId, { itemIds, enrollmentIds }))) return fail(NOT_FOUND);

    const db = getDb();
    const itemRows = new Map<string, { name: string; maxMarks: number }>();
    for (const part of chunked(itemIds)) {
      const rows = await db
        .select({ id: items.id, name: items.name, maxMarks: items.maxMarks })
        .from(items)
        .where(and(eq(items.courseId, input.courseId), inArray(items.id, part)));
      for (const row of rows) itemRows.set(row.id, row);
    }
    const people = await readEnrollments(input.courseId, enrollmentIds);
    const old = await readScores(itemIds);

    const failed: MarkCellFailure[] = [];
    const upserts: MarkUpsert[] = [];
    const deletes: MarkCell[] = [];
    const audited: AuditCell[] = [];

    for (const change of changes) {
      const item = itemRows.get(change.itemId);
      const student = people.get(change.enrollmentId);
      const reject = (error: string) =>
        failed.push({ itemId: change.itemId, enrollmentId: change.enrollmentId, error });
      if (!item || !student) {
        reject(NOT_FOUND);
        continue;
      }
      if (student.status === 'withdrawn') {
        reject('Withdrawn students cannot be edited.');
        continue;
      }
      const before = old.get(cellKey(change.itemId, change.enrollmentId)) ?? null;
      if (change.score === null) {
        if (before === null) continue;
        deletes.push({ itemId: change.itemId, enrollmentId: change.enrollmentId });
        audited.push({ ref: item.name, student: student.code, from: before, to: null });
        continue;
      }
      if (change.score < 0 || change.score > item.maxMarks) {
        reject(`Enter a mark from 0 to ${fmt(item.maxMarks)}.`);
        continue;
      }
      if (!hasAtMostTwoDecimals(change.score)) {
        reject('Use at most 2 decimals.');
        continue;
      }
      if (before === change.score) continue;
      upserts.push({
        itemId: change.itemId,
        enrollmentId: change.enrollmentId,
        score: change.score,
        updatedBy: staff.id,
      });
      audited.push({ ref: item.name, student: student.code, from: before, to: change.score });
    }

    if (audited.length > 0) {
      const stmts: Stmt[] = [
        ...upsertMarksStmts(db, upserts, new Date()),
        ...deleteMarksStmts(db, deletes),
        auditStmt(db, {
          courseId: input.courseId,
          actorType: 'staff',
          actorId: staff.id,
          action: 'marks.save',
          summary: auditSummary(audited),
        }),
      ];
      await runBatch(db, stmts);
    }
    return ok({ saved: changes.length - failed.length, failed });
  },
  { revalidate: false },
);

async function readEnrollments(
  courseId: string,
  enrollmentIds: readonly string[],
): Promise<Map<string, { status: 'active' | 'withdrawn'; code: string }>> {
  const db = getDb();
  const out = new Map<string, { status: 'active' | 'withdrawn'; code: string }>();
  for (const part of chunked(enrollmentIds)) {
    const rows = await db
      .select({ id: enrollments.id, status: enrollments.status, code: students.studentCode })
      .from(enrollments)
      .innerJoin(students, eq(students.id, enrollments.studentId))
      .where(and(eq(enrollments.courseId, courseId), inArray(enrollments.id, part)));
    for (const row of rows) out.set(row.id, { status: row.status, code: row.code });
  }
  return out;
}

export const setItemPublishedFromGrid = courseAction(
  'manage',
  setItemPublishedFromGridSchema,
  async ({ input, staff }) => {
    if (!(await assertCourseRefs(input.courseId, { itemIds: [input.itemId] }))) return fail(NOT_FOUND);
    const db = getDb();
    const rows = await db
      .select({ name: items.name })
      .from(items)
      .where(and(eq(items.courseId, input.courseId), eq(items.id, input.itemId)))
      .limit(1);
    const current = rows[0];
    if (!current) return fail(NOT_FOUND);
    await runBatch(db, [
      db
        .update(items)
        .set({ published: input.published })
        .where(and(eq(items.courseId, input.courseId), eq(items.id, input.itemId))),
      auditStmt(db, {
        courseId: input.courseId,
        actorType: 'staff',
        actorId: staff.id,
        action: input.published ? 'item.publish' : 'item.unpublish',
        summary: JSON.stringify({ item: current.name }),
      }),
    ]);
    return ok({ published: input.published });
  },
  { revalidate: false },
);

export const fillBonusFromAttendance = courseAction(
  'marks',
  fillBonusFromAttendanceSchema,
  async ({ input, staff }) => {
    if (!(await assertCourseRefs(input.courseId, { itemIds: [input.itemId] }))) return fail(NOT_FOUND);
    const bundle = await loadCourseBundle(input.courseId);
    const item = bundle.items.find((entry) => entry.id === input.itemId);
    if (!item) return fail(NOT_FOUND);
    if (item.kind !== 'bonus') return fail('Only bonus items can be filled from attendance.');

    const config = bundle.settings.attendance;
    if (input.values.length !== config.bands.length) {
      return fail('The attendance bands changed. Close this window and open it again.');
    }
    if (input.values.some((value) => value > item.maxMarks || !hasAtMostTwoDecimals(value))) {
      return fail(`Enter values from 0 to ${fmt(item.maxMarks)}, with at most 2 decimals.`);
    }

    const attendance = computeAttendance({
      sessions: bundle.sessions,
      records: bundle.attendance,
      enrollments: bundle.students.map((student) => ({ id: student.enrollmentId, status: student.status })),
      config,
    });
    const old = new Map<string, number>();
    for (const mark of bundle.marks) if (mark.itemId === item.id) old.set(mark.enrollmentId, mark.score);

    const upserts: MarkUpsert[] = [];
    const audited: AuditCell[] = [];
    const cells: Array<{ enrollmentId: string; score: number }> = [];
    for (const student of bundle.students) {
      if (student.status !== 'active') continue;
      const percent = attendance.students[student.enrollmentId]?.percent ?? null;
      if (percent === null) continue;
      const band = bandFor(percent, config.bands);
      const value = band ? input.values[config.bands.indexOf(band)] : undefined;
      if (value === undefined) continue;
      const score = Math.min(value, item.maxMarks);
      cells.push({ enrollmentId: student.enrollmentId, score });
      const before = old.get(student.enrollmentId) ?? null;
      if (before === score) continue;
      upserts.push({ itemId: item.id, enrollmentId: student.enrollmentId, score, updatedBy: staff.id });
      audited.push({ ref: item.name, student: student.studentCode, from: before, to: score });
    }

    const db = getDb();
    if (audited.length > 0) {
      await runBatch(db, [
        ...upsertMarksStmts(db, upserts, new Date()),
        auditStmt(db, {
          courseId: input.courseId,
          actorType: 'staff',
          actorId: staff.id,
          action: 'marks.fill-from-attendance',
          summary: auditSummary(audited),
        }),
      ]);
    }
    return ok({ cells });
  },
);
