import 'server-only';
import { and, eq } from 'drizzle-orm';
import type { Db } from '@/lib/db';
import type { Stmt } from '@/lib/db/writes';
import { adjustments } from '@/lib/db/schema';
import { newId } from '@/lib/ids';
import type { LinkedAdjustmentPlan } from './linked';

export type ExistingLinked = { id: string; createdAt: Date; visibleToStudent: boolean };

/** The linked adjustment of a case, scoped to the course. */
export async function loadLinkedAdjustment(db: Db, courseId: string, caseId: string): Promise<ExistingLinked | null> {
  const rows = await db
    .select({ id: adjustments.id, createdAt: adjustments.createdAt, visibleToStudent: adjustments.visibleToStudent })
    .from(adjustments)
    .where(and(eq(adjustments.courseId, courseId), eq(adjustments.integrityCaseId, caseId)))
    .orderBy(adjustments.createdAt, adjustments.id);
  return rows[0] ?? null;
}

/**
 * Statements that leave exactly the planned linked adjustment for a case: every old linked row goes,
 * then one is inserted when the plan has one. An existing row keeps its id and date. Put these after
 * the statement that writes the case, because the adjustment points at it.
 * Used by create, update and paste. Deleting a case uses deleteIntegrityCaseStmts.
 */
export function linkedAdjustmentStmts(
  db: Db,
  args: {
    courseId: string;
    caseId: string;
    enrollmentId: string;
    plan: LinkedAdjustmentPlan | null;
    existing: ExistingLinked | null;
    isNewCase?: boolean;
    actorId: string | null;
    now: Date;
  },
): Stmt[] {
  const stmts: Stmt[] = [];
  if (args.isNewCase !== true) {
    stmts.push(
      db
        .delete(adjustments)
        .where(and(eq(adjustments.courseId, args.courseId), eq(adjustments.integrityCaseId, args.caseId))),
    );
  }
  if (args.plan) {
    stmts.push(
      db.insert(adjustments).values({
        id: args.existing?.id ?? newId(),
        courseId: args.courseId,
        enrollmentId: args.enrollmentId,
        componentId: args.plan.componentId,
        points: args.plan.points,
        reason: args.plan.reason,
        visibleToStudent: args.plan.visibleToStudent,
        integrityCaseId: args.caseId,
        createdAt: args.existing?.createdAt ?? args.now,
        createdBy: args.actorId,
      }),
    );
  }
  return stmts;
}
