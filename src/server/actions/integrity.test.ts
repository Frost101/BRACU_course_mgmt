import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSession } from '@/lib/auth/session';
import { addCourse, addStaff, assign, pointAppAtDb, restoreApp, snapshotEnv, TestCookieJar } from '@/lib/auth/test-kit';
import { adjustments, authSessions, components, enrollments, integrityCases, items, students } from '@/lib/db/schema';
import { newId } from '@/lib/ids';
import { createTestDb, type TestDb } from '@/test/db';

const holder = vi.hoisted(() => ({ jar: null as unknown }));

vi.mock('next/headers', async () => {
  const kit = await import('@/lib/auth/test-kit');
  const testJar = new kit.TestCookieJar();
  holder.jar = testJar;
  return { cookies: async () => testJar, headers: async () => new Headers() };
});
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', async () => {
  const kit = await import('@/lib/auth/test-kit');
  return {
    redirect: (target: string): never => {
      throw new kit.TestNavigation('redirect', target);
    },
    notFound: (): never => {
      throw new kit.TestNavigation('not-found', null);
    },
    unstable_rethrow: (error: unknown): void => {
      if (error instanceof kit.TestNavigation) throw error;
    },
  };
});

import { createCase, deleteCase, pasteCases, updateCase } from './integrity';
import { deleteAdjustment, setAdjustmentVisible, updateAdjustment, createAdjustments, pasteAdjustments } from './adjustments';

function theJar(): TestCookieJar {
  if (!(holder.jar instanceof TestCookieJar)) throw new Error('cookie jar missing');
  return holder.jar;
}

describe('integrity and adjustment actions', () => {
  let testDb: TestDb;
  const previous = snapshotEnv(['DATABASE_URL', 'TURSO_DATABASE_URL']);

  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => {
    await testDb.cleanup();
  });
  beforeEach(async () => {
    theJar().clear();
    await testDb.db.delete(authSessions);
    pointAppAtDb(testDb.url);
  });
  afterEach(() => restoreApp(previous));

  async function enroll(courseId: string, code: string) {
    const studentId = newId();
    const enrollmentId = newId();
    await testDb.db.insert(students).values({ id: studentId, studentCode: code, name: `Student ${code}` });
    await testDb.db.insert(enrollments).values({ id: enrollmentId, courseId, studentId });
    return enrollmentId;
  }

  async function setup() {
    const owner = await addStaff(testDb.db, { role: 'owner' });
    await createSession('staff', owner.id, { persistent: true });
    const course = await addCourse(testDb.db);
    const other = await addCourse(testDb.db, { code: 'CSE999' });
    const tag = newId().toUpperCase();
    const first = await enroll(course.id, `A${tag}1`);
    const second = await enroll(course.id, `A${tag}2`);
    const foreign = await enroll(other.id, `B${tag}1`);
    const quizId = newId();
    await testDb.db.insert(components).values({ id: quizId, courseId: course.id, name: 'Quiz', weight: 15, aggregation: 'sum', position: 0 });
    const foreignComponent = newId();
    await testDb.db.insert(components).values({ id: foreignComponent, courseId: other.id, name: 'Other', weight: 10, aggregation: 'sum', position: 0 });
    const itemId = newId();
    await testDb.db.insert(items).values({ id: itemId, courseId: course.id, componentId: quizId, name: 'Quiz 1', maxMarks: 10, position: 0 });
    return { owner, course, other, first, second, foreign, quizId, foreignComponent, itemId };
  }

  const linked = (caseId: string) => testDb.db.select().from(adjustments).where(eq(adjustments.integrityCaseId, caseId));

  const caseInput = (courseId: string, enrollmentId: string, extra: Record<string, unknown> = {}) => ({
    courseId,
    enrollmentId,
    itemId: null,
    title: 'Project report',
    similarity: 40,
    aiPercent: null,
    link: '',
    status: 'open',
    penaltyPoints: null,
    penaltyComponentId: null,
    showToStudent: true,
    note: '',
    ...extra,
  });

  it('keeps one linked adjustment through create, update and delete of a case', async () => {
    const { course, first, quizId } = await setup();
    const created = await createCase(caseInput(course.id, first, { status: 'penalized', penaltyPoints: 2, penaltyComponentId: quizId }));
    if (!created.ok) throw new Error(created.error);
    const { caseId } = created.data;
    expect(await linked(caseId)).toMatchObject([{ points: -2, componentId: quizId, reason: 'Academic integrity: Project report', visibleToStudent: true, enrollmentId: first }]);

    const edited = await updateCase({ ...caseInput(course.id, first, { status: 'penalized', penaltyPoints: 3, showToStudent: false }), caseId });
    expect(edited.ok).toBe(true);
    expect(await linked(caseId)).toMatchObject([{ points: -3, componentId: null, visibleToStudent: false }]);

    expect((await updateCase({ ...caseInput(course.id, first, { status: 'cleared' }), caseId })).ok).toBe(true);
    expect(await linked(caseId)).toHaveLength(0);
    const [row] = await testDb.db.select().from(integrityCases).where(eq(integrityCases.id, caseId));
    expect(row).toMatchObject({ status: 'cleared', penaltyPoints: null });

    expect((await updateCase({ ...caseInput(course.id, first, { status: 'penalized', penaltyPoints: 1 }), caseId })).ok).toBe(true);
    expect(await linked(caseId)).toHaveLength(1);
    expect((await deleteCase({ courseId: course.id, caseId })).ok).toBe(true);
    expect(await linked(caseId)).toHaveLength(0);
    expect(await testDb.db.select().from(integrityCases).where(eq(integrityCases.id, caseId))).toHaveLength(0);
  });

  it('uses the item name when the title is blank and drops a zero penalty', async () => {
    const { course, first, itemId } = await setup();
    const created = await createCase(caseInput(course.id, first, { itemId, title: '', status: 'penalized', penaltyPoints: 0 }));
    if (!created.ok) throw new Error(created.error);
    const [row] = await testDb.db.select().from(integrityCases).where(eq(integrityCases.id, created.data.caseId));
    expect(row).toMatchObject({ title: 'Quiz 1', status: 'penalized', penaltyPoints: null });
    expect(await linked(created.data.caseId)).toHaveLength(0);
  });

  it('rejects ids from another course and non-http links', async () => {
    const { course, first, foreign, foreignComponent } = await setup();
    expect(await createCase(caseInput(course.id, foreign))).toEqual({ ok: false, error: 'Not found.' });
    expect(await createCase(caseInput(course.id, first, { status: 'penalized', penaltyPoints: 1, penaltyComponentId: foreignComponent }))).toEqual({ ok: false, error: 'Not found.' });
    expect(await createCase(caseInput(course.id, first, { link: 'javascript:alert(1)' }))).toMatchObject({ ok: false, fieldErrors: { link: expect.any(String) } });
    expect(await deleteCase({ courseId: course.id, caseId: newId() })).toEqual({ ok: false, error: 'Not found.' });
    expect(await testDb.db.select().from(integrityCases).where(eq(integrityCases.courseId, course.id))).toHaveLength(0);
  });

  it('pastes a report with the status rules and one linked adjustment per penalty', async () => {
    const { course, first, second, foreign } = await setup();
    const rows = [
      { enrollmentId: first, similarity: 62, aiPercent: null, aiHidden: true, link: 'https://example.edu/r/1', penalty: 2 },
      { enrollmentId: second, similarity: 5, aiPercent: 3, aiHidden: false, link: 'ftp://example.edu/x', penalty: null },
    ];
    expect(await pasteCases({ courseId: course.id, itemId: null, title: 'Lab report', penaltyComponentId: null, showToStudent: true, rows: [{ ...rows[0], enrollmentId: foreign }] })).toEqual({ ok: false, error: 'Not found.' });
    const result = await pasteCases({ courseId: course.id, itemId: null, title: 'Lab report', penaltyComponentId: null, showToStudent: false, rows });
    expect(result).toEqual({ ok: true, data: { count: 2 } });
    const cases = await testDb.db.select().from(integrityCases).where(eq(integrityCases.courseId, course.id));
    const byStudent = new Map(cases.map((c) => [c.enrollmentId, c]));
    expect(byStudent.get(first)).toMatchObject({ status: 'penalized', penaltyPoints: 2, note: 'AI under 20% (*%)', aiPercent: null, link: 'https://example.edu/r/1' });
    expect(byStudent.get(second)).toMatchObject({ status: 'cleared', link: null, note: null });
    const firstCase = byStudent.get(first);
    expect(firstCase ? await linked(firstCase.id) : []).toMatchObject([{ points: -2, visibleToStudent: false }]);
    const secondCase = byStudent.get(second);
    expect(secondCase ? await linked(secondCase.id) : []).toHaveLength(0);
  });

  it('creates, pastes, edits, hides and deletes plain adjustments but never touches linked ones', async () => {
    const { course, first, second, foreign, quizId } = await setup();
    expect(await createAdjustments({ courseId: course.id, enrollmentIds: [first, foreign], componentId: null, points: 1, reason: 'x', date: '2026-11-05', visibleToStudent: true })).toEqual({ ok: false, error: 'Not found.' });
    expect(await createAdjustments({ courseId: course.id, enrollmentIds: [first, second], componentId: quizId, points: 1.5, reason: ' Participation ', date: '2026-11-05', visibleToStudent: true })).toEqual({ ok: true, data: { count: 2 } });
    expect(await pasteAdjustments({ courseId: course.id, componentId: null, defaultReason: '', date: '2026-11-05', visibleToStudent: true, rows: [{ enrollmentId: first, points: -1, reason: '' }] })).toMatchObject({ ok: false, fieldErrors: { defaultReason: expect.any(String) } });
    expect(await pasteAdjustments({ courseId: course.id, componentId: null, defaultReason: 'Late', date: '2026-11-05', visibleToStudent: false, rows: [{ enrollmentId: first, points: -1, reason: '' }, { enrollmentId: second, points: 2, reason: 'Great' }] })).toEqual({ ok: true, data: { count: 2 } });
    const all = await testDb.db.select().from(adjustments).where(eq(adjustments.courseId, course.id));
    expect(all).toHaveLength(4);
    expect(all.map((a) => a.reason).sort()).toEqual(['Great', 'Late', 'Participation', 'Participation']);
    const plain = all.find((a) => a.reason === 'Late');
    if (!plain) throw new Error('missing');
    expect((await updateAdjustment({ courseId: course.id, adjustmentId: plain.id, componentId: quizId, points: -2, reason: 'Very late', date: '2026-11-05', visibleToStudent: true })).ok).toBe(true);
    expect((await setAdjustmentVisible({ courseId: course.id, adjustmentId: plain.id, visible: false })).ok).toBe(true);
    const [after] = await testDb.db.select().from(adjustments).where(eq(adjustments.id, plain.id));
    expect(after).toMatchObject({ points: -2, reason: 'Very late', componentId: quizId, visibleToStudent: false });

    const created = await createCase(caseInput(course.id, first, { status: 'penalized', penaltyPoints: 1 }));
    if (!created.ok) throw new Error(created.error);
    const [link] = await linked(created.data.caseId);
    if (!link) throw new Error('missing link');
    const refused = { ok: false, error: 'This penalty belongs to an integrity case. Change it in the integrity log.' };
    expect(await deleteAdjustment({ courseId: course.id, adjustmentId: link.id })).toEqual(refused);
    expect(await setAdjustmentVisible({ courseId: course.id, adjustmentId: link.id, visible: false })).toEqual(refused);
    expect(await updateAdjustment({ courseId: course.id, adjustmentId: link.id, componentId: null, points: -9, reason: 'x', date: '2026-11-05', visibleToStudent: true })).toEqual(refused);
    expect((await deleteAdjustment({ courseId: course.id, adjustmentId: plain.id })).ok).toBe(true);
    expect(await deleteAdjustment({ courseId: course.id, adjustmentId: plain.id })).toEqual({ ok: false, error: 'Not found.' });
  });

  it('refuses assistants and archived courses', async () => {
    const assistant = await addStaff(testDb.db, { role: 'assistant' });
    const course = await addCourse(testDb.db, { code: 'CSE301' });
    await assign(testDb.db, course.id, assistant.id, { marks: true, attendance: true });
    const enrollmentId = await enroll(course.id, `C${newId().toUpperCase()}`);
    await createSession('staff', assistant.id, { persistent: true });
    expect(await createAdjustments({ courseId: course.id, enrollmentIds: [enrollmentId], componentId: null, points: 1, reason: 'x', date: '2026-11-05', visibleToStudent: true })).toEqual({ ok: false, error: 'You do not have access to this.' });
    expect(await createCase(caseInput(course.id, enrollmentId))).toEqual({ ok: false, error: 'You do not have access to this.' });
  });
});
