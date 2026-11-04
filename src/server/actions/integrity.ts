'use server';

import { and, eq, inArray } from 'drizzle-orm';
import { getDb, type Db } from '@/lib/db';
import { deleteIntegrityCaseStmts } from '@/lib/db/deletes';
import { enrollments, integrityCases, items, students } from '@/lib/db/schema';
import { runBatch, type Stmt } from '@/lib/db/writes';
import { auditStmt } from '@/lib/audit';
import { newId } from '@/lib/ids';
import { fail, ok } from '@/lib/result';
import { planLinkedAdjustment } from '@/components/integrity/linked';
import { linkedAdjustmentStmts, loadLinkedAdjustment } from '@/components/integrity/linked-stmts';
import {
  AI_HIDDEN_NOTE,
  createCaseSchema,
  deleteCaseSchema,
  isHttpUrl,
  pasteCasesSchema,
  statusForPaste,
  updateCaseSchema,
} from '@/lib/validation/integrity';
import { courseAction } from '@/server/action-kit';
import { assertCourseRefs, type CourseRefs } from '@/server/scope';

const NOT_FOUND = 'Not found.';
const INSERT_CHUNK = 100;
const AUDIT_ROWS = 30;

type NewCase = typeof integrityCases.$inferInsert;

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

/** The title to store: the typed one, or the item's name. Null when the item is missing. */
async function resolveTitle(db: Db, courseId: string, itemId: string | null, typed: string): Promise<string | null> {
  if (typed !== '') return typed;
  if (itemId === null) return null;
  const rows = await db
    .select({ name: items.name })
    .from(items)
    .where(and(eq(items.courseId, courseId), eq(items.id, itemId)))
    .limit(1);
  return rows[0]?.name ?? null;
}

function refsOf(base: CourseRefs, itemId: string | null, componentId: string | null): CourseRefs {
  return {
    ...base,
    ...(itemId ? { itemIds: [itemId] } : {}),
    ...(componentId ? { componentIds: [componentId] } : {}),
  };
}

async function loadCase(db: Db, courseId: string, caseId: string) {
  const rows = await db
    .select()
    .from(integrityCases)
    .where(and(eq(integrityCases.courseId, courseId), eq(integrityCases.id, caseId)))
    .limit(1);
  return rows[0] ?? null;
}

export const createCase = courseAction('manage', createCaseSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, refsOf({ enrollmentIds: [input.enrollmentId] }, input.itemId, input.penaltyComponentId)))) {
    return fail(NOT_FOUND);
  }
  const db = getDb();
  const title = await resolveTitle(db, input.courseId, input.itemId, input.title);
  if (title === null) return fail(NOT_FOUND);
  const caseId = newId();
  const now = new Date();
  const plan = planLinkedAdjustment({
    status: input.status,
    title,
    penaltyPoints: input.penaltyPoints,
    penaltyComponentId: input.penaltyComponentId,
    showToStudent: input.showToStudent,
  });
  const labels = await studentLabels(db, input.courseId, [input.enrollmentId]);
  await runBatch(db, [
    db.insert(integrityCases).values({
      id: caseId,
      courseId: input.courseId,
      enrollmentId: input.enrollmentId,
      itemId: input.itemId,
      title,
      similarity: input.similarity,
      aiPercent: input.aiPercent,
      link: input.link,
      status: input.status,
      penaltyPoints: input.penaltyPoints,
      penaltyComponentId: input.penaltyComponentId,
      note: input.note,
      createdAt: now,
      updatedAt: now,
    }),
    ...linkedAdjustmentStmts(db, {
      courseId: input.courseId,
      caseId,
      enrollmentId: input.enrollmentId,
      plan,
      existing: null,
      isNewCase: true,
      actorId: staff.id,
      now,
    }),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'integrity.create',
      summary: JSON.stringify({
        student: labels[input.enrollmentId] ?? input.enrollmentId,
        title,
        status: input.status,
        similarity: input.similarity,
        aiPercent: input.aiPercent,
        penalty: plan?.points ?? null,
      }),
    }),
  ]);
  return ok({ caseId });
});

export const updateCase = courseAction('manage', updateCaseSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, refsOf({ caseIds: [input.caseId] }, input.itemId, input.penaltyComponentId)))) {
    return fail(NOT_FOUND);
  }
  const db = getDb();
  const current = await loadCase(db, input.courseId, input.caseId);
  if (!current) return fail(NOT_FOUND);
  const title = await resolveTitle(db, input.courseId, input.itemId, input.title);
  if (title === null) return fail(NOT_FOUND);
  const existing = await loadLinkedAdjustment(db, input.courseId, input.caseId);
  const now = new Date();
  const plan = planLinkedAdjustment({
    status: input.status,
    title,
    penaltyPoints: input.penaltyPoints,
    penaltyComponentId: input.penaltyComponentId,
    showToStudent: input.showToStudent,
  });
  const labels = await studentLabels(db, input.courseId, [current.enrollmentId]);
  await runBatch(db, [
    db
      .update(integrityCases)
      .set({
        itemId: input.itemId,
        title,
        similarity: input.similarity,
        aiPercent: input.aiPercent,
        link: input.link,
        status: input.status,
        penaltyPoints: input.penaltyPoints,
        penaltyComponentId: input.penaltyComponentId,
        note: input.note,
        updatedAt: now,
      })
      .where(and(eq(integrityCases.courseId, input.courseId), eq(integrityCases.id, input.caseId))),
    ...linkedAdjustmentStmts(db, {
      courseId: input.courseId,
      caseId: input.caseId,
      enrollmentId: current.enrollmentId,
      plan,
      existing,
      actorId: staff.id,
      now,
    }),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'integrity.update',
      summary: JSON.stringify({
        student: labels[current.enrollmentId] ?? current.enrollmentId,
        title,
        from: {
          status: current.status,
          similarity: current.similarity,
          aiPercent: current.aiPercent,
          penalty: current.penaltyPoints,
        },
        to: {
          status: input.status,
          similarity: input.similarity,
          aiPercent: input.aiPercent,
          penalty: input.penaltyPoints,
        },
      }),
    }),
  ]);
  return ok();
});

export const deleteCase = courseAction('manage', deleteCaseSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, { caseIds: [input.caseId] }))) return fail(NOT_FOUND);
  const db = getDb();
  const current = await loadCase(db, input.courseId, input.caseId);
  if (!current) return fail(NOT_FOUND);
  const existing = await loadLinkedAdjustment(db, input.courseId, input.caseId);
  const labels = await studentLabels(db, input.courseId, [current.enrollmentId]);
  await runBatch(db, [
    ...deleteIntegrityCaseStmts(db, input.courseId, input.caseId),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'integrity.delete',
      summary: JSON.stringify({
        student: labels[current.enrollmentId] ?? current.enrollmentId,
        title: current.title,
        status: current.status,
        removedPenalty: existing !== null,
      }),
    }),
  ]);
  return ok();
});

export const pasteCases = courseAction('manage', pasteCasesSchema, async ({ input, staff }) => {
  const enrollmentIds = [...new Set(input.rows.map((row) => row.enrollmentId))];
  if (!(await assertCourseRefs(input.courseId, refsOf({ enrollmentIds }, input.itemId, input.penaltyComponentId)))) {
    return fail(NOT_FOUND);
  }
  const db = getDb();
  const title = await resolveTitle(db, input.courseId, input.itemId, input.title);
  if (title === null) return fail(NOT_FOUND);
  const labels = await studentLabels(db, input.courseId, enrollmentIds);
  const now = new Date();

  const caseRows: NewCase[] = [];
  const linkStmts: Stmt[] = [];
  const entries: Array<{ student: string; status: string; similarity: number | null; aiPercent: number | null; penalty: number | null }> = [];
  for (const row of input.rows) {
    const penalty = row.penalty !== null && row.penalty > 0 ? row.penalty : null;
    const status = statusForPaste({ similarity: row.similarity, aiPercent: row.aiPercent, penalty });
    const caseId = newId();
    const penaltyPoints = status === 'penalized' ? penalty : null;
    const penaltyComponentId = penaltyPoints === null ? null : input.penaltyComponentId;
    caseRows.push({
      id: caseId,
      courseId: input.courseId,
      enrollmentId: row.enrollmentId,
      itemId: input.itemId,
      title,
      similarity: row.similarity,
      aiPercent: row.aiPercent,
      link: row.link !== null && isHttpUrl(row.link) ? row.link : null,
      status,
      penaltyPoints,
      penaltyComponentId,
      note: row.aiHidden ? AI_HIDDEN_NOTE : null,
      createdAt: now,
      updatedAt: now,
    });
    linkStmts.push(
      ...linkedAdjustmentStmts(db, {
        courseId: input.courseId,
        caseId,
        enrollmentId: row.enrollmentId,
        plan: planLinkedAdjustment({
          status,
          title,
          penaltyPoints,
          penaltyComponentId,
          showToStudent: input.showToStudent,
        }),
        existing: null,
        isNewCase: true,
        actorId: staff.id,
        now,
      }),
    );
    entries.push({
      student: labels[row.enrollmentId] ?? row.enrollmentId,
      status,
      similarity: row.similarity,
      aiPercent: row.aiPercent,
      penalty: penaltyPoints,
    });
  }

  const insertCases: Stmt[] = [];
  for (let start = 0; start < caseRows.length; start += INSERT_CHUNK) {
    insertCases.push(db.insert(integrityCases).values(caseRows.slice(start, start + INSERT_CHUNK)));
  }
  await runBatch(db, [
    ...insertCases,
    ...linkStmts,
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'integrity.paste',
      summary: JSON.stringify({
        title,
        count: caseRows.length,
        penalized: entries.filter((entry) => entry.status === 'penalized').length,
        entries: entries.slice(0, AUDIT_ROWS),
      }),
    }),
  ]);
  return ok({ count: caseRows.length });
});
