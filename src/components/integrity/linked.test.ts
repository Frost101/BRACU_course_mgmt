import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteIntegrityCaseStmts } from '@/lib/db/deletes';
import { adjustments, courses, enrollments, integrityCases, students } from '@/lib/db/schema';
import { runBatch } from '@/lib/db/writes';
import { newId } from '@/lib/ids';
import { createTestDb, type TestDb } from '@/test/db';
import { linkedReason, planLinkedAdjustment } from './linked';
import { linkedAdjustmentStmts, loadLinkedAdjustment } from './linked-stmts';

describe('planLinkedAdjustment', () => {
  const base = { status: 'penalized' as const, title: 'Assignment 1', penaltyPoints: 2, penaltyComponentId: 'c1', showToStudent: true };

  it('makes one negative adjustment for a penalized case with points', () => {
    expect(planLinkedAdjustment(base)).toEqual({
      points: -2,
      componentId: 'c1',
      reason: 'Academic integrity: Assignment 1',
      visibleToStudent: true,
    });
    expect(linkedReason('Quiz 2')).toBe('Academic integrity: Quiz 2');
  });
  it('targets the course total when no component is chosen and follows the switch', () => {
    expect(planLinkedAdjustment({ ...base, penaltyComponentId: null, showToStudent: false })).toMatchObject({
      componentId: null,
      visibleToStudent: false,
    });
  });
  it('makes none for other statuses or empty penalties', () => {
    expect(planLinkedAdjustment({ ...base, status: 'open' })).toBeNull();
    expect(planLinkedAdjustment({ ...base, status: 'cleared' })).toBeNull();
    expect(planLinkedAdjustment({ ...base, penaltyPoints: 0 })).toBeNull();
    expect(planLinkedAdjustment({ ...base, penaltyPoints: null })).toBeNull();
  });
});

describe('linkedAdjustmentStmts', () => {
  let testDb: TestDb;
  const courseId = newId();
  const enrollmentId = newId();
  const actor = null;

  beforeAll(async () => {
    testDb = await createTestDb();
    const studentId = newId();
    await testDb.db.insert(courses).values({
      id: courseId,
      code: 'TST101',
      title: 'Test course',
      section: '1',
      semester: 'Fall 2026',
      department: 'CSE',
      facultyName: 'Dr Test',
      settings: {},
    });
    await testDb.db.insert(students).values({ id: studentId, studentCode: '21300001', name: 'Test Student' });
    await testDb.db.insert(enrollments).values({ id: enrollmentId, courseId, studentId });
  });
  afterAll(async () => {
    await testDb.cleanup();
  });

  async function linkedRows(caseId: string) {
    return testDb.db.select().from(adjustments).where(eq(adjustments.integrityCaseId, caseId));
  }

  it('keeps exactly one adjustment through create, update, clear and delete', async () => {
    const { db } = testDb;
    const caseId = newId();
    const now = new Date();
    const plan = planLinkedAdjustment({ status: 'penalized', title: 'Lab 1', penaltyPoints: 3, penaltyComponentId: null, showToStudent: true });

    await runBatch(db, [
      db.insert(integrityCases).values({
        id: caseId,
        courseId,
        enrollmentId,
        title: 'Lab 1',
        status: 'penalized',
        penaltyPoints: 3,
      }),
      ...linkedAdjustmentStmts(db, { courseId, caseId, enrollmentId, plan, existing: null, isNewCase: true, actorId: actor, now }),
    ]);
    const created = await linkedRows(caseId);
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ points: -3, componentId: null, reason: 'Academic integrity: Lab 1', visibleToStudent: true });

    // Update: more points, hidden. The row keeps its id.
    const existing = await loadLinkedAdjustment(db, courseId, caseId);
    expect(existing?.id).toBe(created[0]?.id);
    const next = planLinkedAdjustment({ status: 'penalized', title: 'Lab 1', penaltyPoints: 5, penaltyComponentId: null, showToStudent: false });
    await runBatch(db, linkedAdjustmentStmts(db, { courseId, caseId, enrollmentId, plan: next, existing, actorId: actor, now: new Date() }));
    const updated = await linkedRows(caseId);
    expect(updated).toHaveLength(1);
    expect(updated[0]).toMatchObject({ id: created[0]?.id, points: -5, visibleToStudent: false });

    // Clearing the case removes the adjustment.
    await runBatch(db, linkedAdjustmentStmts(db, { courseId, caseId, enrollmentId, plan: null, existing: updated[0] ? { id: updated[0].id, createdAt: updated[0].createdAt, visibleToStudent: false } : null, actorId: actor, now: new Date() }));
    expect(await linkedRows(caseId)).toHaveLength(0);

    // Penalize again, then delete the case: the adjustment goes with it.
    await runBatch(db, linkedAdjustmentStmts(db, { courseId, caseId, enrollmentId, plan, existing: null, actorId: actor, now: new Date() }));
    expect(await linkedRows(caseId)).toHaveLength(1);
    await runBatch(db, deleteIntegrityCaseStmts(db, courseId, caseId));
    expect(await linkedRows(caseId)).toHaveLength(0);
    expect(await db.select().from(integrityCases).where(eq(integrityCases.id, caseId))).toHaveLength(0);
  });

  it('collapses stray duplicate linked rows into one', async () => {
    const { db } = testDb;
    const caseId = newId();
    const now = new Date();
    await db.insert(integrityCases).values({ id: caseId, courseId, enrollmentId, title: 'Dup', status: 'penalized', penaltyPoints: 1 });
    for (const points of [-1, -1]) {
      await db.insert(adjustments).values({ id: newId(), courseId, enrollmentId, points, reason: 'x', integrityCaseId: caseId });
    }
    const existing = await loadLinkedAdjustment(db, courseId, caseId);
    const plan = planLinkedAdjustment({ status: 'penalized', title: 'Dup', penaltyPoints: 1, penaltyComponentId: null, showToStudent: true });
    await runBatch(db, linkedAdjustmentStmts(db, { courseId, caseId, enrollmentId, plan, existing, actorId: actor, now }));
    expect(await linkedRows(caseId)).toHaveLength(1);
  });
});
