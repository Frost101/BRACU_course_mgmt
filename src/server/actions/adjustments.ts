'use server';

import { and, eq, inArray } from 'drizzle-orm';
import { getDb, type Db } from '@/lib/db';
import { adjustments, enrollments, students } from '@/lib/db/schema';
import { runBatch, type Stmt } from '@/lib/db/writes';
import { auditStmt } from '@/lib/audit';
import { newId } from '@/lib/ids';
import { fail, ok } from '@/lib/result';
import {
  createAdjustmentsSchema,
  deleteAdjustmentSchema,
  pasteAdjustmentsSchema,
  setAdjustmentVisibleSchema,
  updateAdjustmentSchema,
} from '@/lib/validation/adjustments';
import { courseAction } from '@/server/action-kit';
import { assertCourseRefs } from '@/server/scope';

const NOT_FOUND = 'Not found.';
const LINKED = 'This penalty belongs to an integrity case. Change it in the integrity log.';
const INSERT_CHUNK = 200;
const AUDIT_STUDENTS = 30;

type NewAdjustment = typeof adjustments.$inferInsert;

/** 'code name' labels for audit summaries, scoped to the course. */
async function studentLabels(db: Db, courseId: string, enrollmentIds: readonly string[]): Promise<Record<string, string>> {
  const unique = [...new Set(enrollmentIds)];
  if (unique.length === 0) return {};
  const rows = await db
    .select({ id: enrollments.id, code: students.studentCode, name: students.name })
    .from(enrollments)
    .innerJoin(students, eq(students.id, enrollments.studentId))
    .where(and(eq(enrollments.courseId, courseId), inArray(enrollments.id, unique)));
  const labels: Record<string, string> = {};
  for (const row of rows) labels[row.id] = `${row.code} ${row.name}`;
  return labels;
}

function insertStmts(db: Db, rows: readonly NewAdjustment[]): Stmt[] {
  const stmts: Stmt[] = [];
  for (let start = 0; start < rows.length; start += INSERT_CHUNK) {
    stmts.push(db.insert(adjustments).values(rows.slice(start, start + INSERT_CHUNK)));
  }
  return stmts;
}

export const createAdjustments = courseAction('manage', createAdjustmentsSchema, async ({ input, staff }) => {
  const enrollmentIds = [...new Set(input.enrollmentIds)];
  const refs = {
    enrollmentIds,
    ...(input.componentId ? { componentIds: [input.componentId] } : {}),
  };
  if (!(await assertCourseRefs(input.courseId, refs))) return fail(NOT_FOUND);
  const db = getDb();
  const now = new Date();
  const rows = enrollmentIds.map<NewAdjustment>((enrollmentId) => ({
    id: newId(),
    courseId: input.courseId,
    enrollmentId,
    componentId: input.componentId,
    points: input.points,
    reason: input.reason,
    date: input.date,
    visibleToStudent: input.visibleToStudent,
    integrityCaseId: null,
    createdAt: now,
    createdBy: staff.id,
  }));
  const labels = await studentLabels(db, input.courseId, enrollmentIds);
  await runBatch(db, [
    ...insertStmts(db, rows),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'adjustment.create',
      summary: JSON.stringify({
        count: rows.length,
        points: input.points,
        reason: input.reason,
        date: input.date,
        componentId: input.componentId,
        visibleToStudent: input.visibleToStudent,
        students: enrollmentIds.slice(0, AUDIT_STUDENTS).map((id) => labels[id] ?? id),
      }),
    }),
  ]);
  return ok({ count: rows.length });
});

export const pasteAdjustments = courseAction('manage', pasteAdjustmentsSchema, async ({ input, staff }) => {
  const enrollmentIds = [...new Set(input.rows.map((row) => row.enrollmentId))];
  const refs = {
    enrollmentIds,
    ...(input.componentId ? { componentIds: [input.componentId] } : {}),
  };
  if (!(await assertCourseRefs(input.courseId, refs))) return fail(NOT_FOUND);
  const db = getDb();
  const now = new Date();
  const rows = input.rows.map<NewAdjustment>((row) => ({
    id: newId(),
    courseId: input.courseId,
    enrollmentId: row.enrollmentId,
    componentId: input.componentId,
    points: row.points,
    reason: row.reason === '' ? input.defaultReason : row.reason,
    date: input.date,
    visibleToStudent: input.visibleToStudent,
    integrityCaseId: null,
    createdAt: now,
    createdBy: staff.id,
  }));
  const labels = await studentLabels(db, input.courseId, enrollmentIds);
  await runBatch(db, [
    ...insertStmts(db, rows),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'adjustment.paste',
      summary: JSON.stringify({
        count: rows.length,
        date: input.date,
        componentId: input.componentId,
        visibleToStudent: input.visibleToStudent,
        entries: rows.slice(0, AUDIT_STUDENTS).map((row) => ({
          student: labels[row.enrollmentId] ?? row.enrollmentId,
          points: row.points,
          reason: row.reason,
        })),
      }),
    }),
  ]);
  return ok({ count: rows.length });
});

async function loadAdjustment(db: Db, courseId: string, adjustmentId: string) {
  const rows = await db
    .select()
    .from(adjustments)
    .where(and(eq(adjustments.courseId, courseId), eq(adjustments.id, adjustmentId)))
    .limit(1);
  return rows[0] ?? null;
}

export const updateAdjustment = courseAction('manage', updateAdjustmentSchema, async ({ input, staff }) => {
  const refs = {
    adjustmentIds: [input.adjustmentId],
    ...(input.componentId ? { componentIds: [input.componentId] } : {}),
  };
  if (!(await assertCourseRefs(input.courseId, refs))) return fail(NOT_FOUND);
  const db = getDb();
  const current = await loadAdjustment(db, input.courseId, input.adjustmentId);
  if (!current) return fail(NOT_FOUND);
  if (current.integrityCaseId !== null) return fail(LINKED);
  const labels = await studentLabels(db, input.courseId, [current.enrollmentId]);
  await runBatch(db, [
    db
      .update(adjustments)
      .set({
        componentId: input.componentId,
        points: input.points,
        reason: input.reason,
        date: input.date,
        visibleToStudent: input.visibleToStudent,
      })
      .where(and(eq(adjustments.courseId, input.courseId), eq(adjustments.id, input.adjustmentId))),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'adjustment.update',
      summary: JSON.stringify({
        student: labels[current.enrollmentId] ?? current.enrollmentId,
        from: {
          componentId: current.componentId,
          points: current.points,
          reason: current.reason,
          date: current.date,
          visibleToStudent: current.visibleToStudent,
        },
        to: {
          componentId: input.componentId,
          points: input.points,
          reason: input.reason,
          date: input.date,
          visibleToStudent: input.visibleToStudent,
        },
      }),
    }),
  ]);
  return ok();
});

export const setAdjustmentVisible = courseAction('manage', setAdjustmentVisibleSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, { adjustmentIds: [input.adjustmentId] }))) return fail(NOT_FOUND);
  const db = getDb();
  const current = await loadAdjustment(db, input.courseId, input.adjustmentId);
  if (!current) return fail(NOT_FOUND);
  if (current.integrityCaseId !== null) return fail(LINKED);
  const labels = await studentLabels(db, input.courseId, [current.enrollmentId]);
  await runBatch(db, [
    db
      .update(adjustments)
      .set({ visibleToStudent: input.visible })
      .where(and(eq(adjustments.courseId, input.courseId), eq(adjustments.id, input.adjustmentId))),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: input.visible ? 'adjustment.show' : 'adjustment.hide',
      summary: JSON.stringify({
        student: labels[current.enrollmentId] ?? current.enrollmentId,
        points: current.points,
        reason: current.reason,
      }),
    }),
  ]);
  return ok();
});

export const deleteAdjustment = courseAction('manage', deleteAdjustmentSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, { adjustmentIds: [input.adjustmentId] }))) return fail(NOT_FOUND);
  const db = getDb();
  const current = await loadAdjustment(db, input.courseId, input.adjustmentId);
  if (!current) return fail(NOT_FOUND);
  if (current.integrityCaseId !== null) return fail(LINKED);
  const labels = await studentLabels(db, input.courseId, [current.enrollmentId]);
  await runBatch(db, [
    db.delete(adjustments).where(and(eq(adjustments.courseId, input.courseId), eq(adjustments.id, input.adjustmentId))),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'adjustment.delete',
      summary: JSON.stringify({
        student: labels[current.enrollmentId] ?? current.enrollmentId,
        componentId: current.componentId,
        points: current.points,
        reason: current.reason,
      }),
    }),
  ]);
  return ok();
});
