import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSession } from '@/lib/auth/session';
import { addCourse, addStaff, pointAppAtDb, restoreApp, snapshotEnv, TestCookieJar } from '@/lib/auth/test-kit';
import {
  adjustments,
  appSettings,
  attendance,
  auditLog,
  authSessions,
  classSessions,
  components,
  enrollments,
  items,
  marks,
  students,
} from '@/lib/db/schema';
import { sendMany } from '@/lib/email/mailer';
import { newId } from '@/lib/ids';
import { createTestDb, type TestDb } from '@/test/db';
import { applyRoster } from '@/server/services/roster';
import {
  makeAdjustmentsVisible,
  publishItemForEmail,
  publishItemsForEmail,
  savePortalSettings,
  sendAttendanceWarningBatch,
  sendComponentMarksBatch,
  sendInvitesBatch,
  sendMarksBatch,
  sendReportBatch,
} from './portal';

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
vi.mock('@/lib/email/mailer', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/email/mailer')>();
  return {
    ...actual,
    sendMany: vi.fn(async (messages: Array<{ to: string }>) => messages.map((m) => ({ to: m.to, ok: true }))),
  };
});

function theJar(): TestCookieJar {
  if (!(holder.jar instanceof TestCookieJar)) throw new Error('cookie jar missing');
  return holder.jar;
}

const ENV_NAMES = ['DATABASE_URL', 'TURSO_DATABASE_URL', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'APP_URL'];
const EMAIL_ENV = { SMTP_HOST: 'smtp.example.test', SMTP_USER: 'sender', SMTP_PASS: 'secret', APP_URL: 'https://portal.example.test' };

describe('portal actions', () => {
  let testDb: TestDb;
  const previous = snapshotEnv(ENV_NAMES);

  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => {
    await testDb.cleanup();
  });
  beforeEach(async () => {
    theJar().clear();
    vi.mocked(sendMany).mockClear();
    await testDb.db.delete(authSessions);
    await testDb.db.delete(appSettings);
    pointAppAtDb(testDb.url, EMAIL_ENV);
  });
  afterEach(() => restoreApp(previous));

  async function setup() {
    const owner = await addStaff(testDb.db, { role: 'owner' });
    await createSession('staff', owner.id, { persistent: true });
    const course = await addCourse(testDb.db);
    const other = await addCourse(testDb.db, { code: 'CSE999' });
    const tag = newId().toUpperCase();
    const rows = [1, 2, 3, 4, 5].map((n) => ({
      studentCode: `P${tag}${n}`,
      name: `Student ${n}`,
      email: n === 5 ? null : `s${n}.${tag.toLowerCase()}@example.edu`,
      serial: n,
    }));
    await applyRoster(course.id, rows, { staffId: owner.id }, { pastSessionsStatusKey: null, updateExisting: false });
    await applyRoster(other.id, [{ studentCode: `Q${tag}1`, name: 'Elsewhere', email: null, serial: 1 }], { staffId: owner.id }, { pastSessionsStatusKey: null, updateExisting: false });
    const enrolled = async (courseId: string) =>
      testDb.db
        .select({ id: enrollments.id, name: students.name })
        .from(enrollments)
        .innerJoin(students, eq(students.id, enrollments.studentId))
        .where(eq(enrollments.courseId, courseId))
        .orderBy(enrollments.serial);
    const roster = await enrolled(course.id);
    const foreign = (await enrolled(other.id))[0];
    if (!foreign) throw new Error('missing foreign enrollment');

    const componentId = newId();
    await testDb.db.insert(components).values({ id: componentId, courseId: course.id, name: 'Quiz', weight: 10, aggregation: 'sum', position: 1 });
    const itemId = newId();
    await testDb.db.insert(items).values({ id: itemId, courseId: course.id, componentId, name: 'Quiz 1', maxMarks: 10, published: true, position: 1 });
    const hiddenItemId = newId();
    await testDb.db.insert(items).values({ id: hiddenItemId, courseId: course.id, componentId, name: 'Secret quiz', maxMarks: 10, published: false, position: 2 });
    const foreignComponent = newId();
    await testDb.db.insert(components).values({ id: foreignComponent, courseId: other.id, name: 'Quiz', weight: 10, aggregation: 'sum', position: 1 });
    const foreignItem = newId();
    await testDb.db.insert(items).values({ id: foreignItem, courseId: other.id, componentId: foreignComponent, name: 'Foreign', maxMarks: 10, position: 1 });
    return { owner, course, other, roster, foreign, componentId, itemId, hiddenItemId, foreignComponent, foreignItem };
  }

  async function enterMarks(itemId: string, ids: string[]) {
    await testDb.db.insert(marks).values(ids.map((id, index) => ({ itemId, enrollmentId: id, score: 6 + index, updatedBy: null })));
  }

  function sentMessages() {
    return vi.mocked(sendMany).mock.calls.flatMap(([messages]) => messages);
  }

  it('refuses to show grades while adjustments are hidden, then allows it once they are visible', async () => {
    const { owner, course, roster, other, foreign } = await setup();
    const first = roster[0];
    if (!first) throw new Error('missing');
    const adjustmentId = newId();
    await testDb.db.insert(adjustments).values({ id: adjustmentId, courseId: course.id, enrollmentId: first.id, points: -2, reason: 'Late', visibleToStudent: false, createdBy: owner.id });
    const base = { courseId: course.id, visible: true, showAttendance: true, showClassAverage: true, showRunningTotal: true, showPredictor: true, showAdjustments: true, announcement: 'Hello' };

    const refused = await savePortalSettings({ ...base, showGrade: true });
    expect(refused.ok).toBe(false);
    expect(refused.ok === false && refused.fieldErrors?.showGrade).toBeTruthy();

    // An id from another course is rejected whole.
    const foreignAdjustment = newId();
    await testDb.db.insert(adjustments).values({ id: foreignAdjustment, courseId: other.id, enrollmentId: foreign.id, points: 1, reason: 'x', visibleToStudent: false });
    expect(await makeAdjustmentsVisible({ courseId: course.id, adjustmentIds: [adjustmentId, foreignAdjustment] })).toEqual({ ok: false, error: 'Not found.' });
    const [stillHidden] = await testDb.db.select({ v: adjustments.visibleToStudent }).from(adjustments).where(eq(adjustments.id, adjustmentId));
    expect(stillHidden?.v).toBe(false);

    expect(await makeAdjustmentsVisible({ courseId: course.id, adjustmentIds: [adjustmentId] })).toEqual({ ok: true, data: { count: 1 } });
    const saved = await savePortalSettings({ ...base, showGrade: true });
    expect(saved).toEqual({ ok: true, data: { changed: ['showGrade', 'announcement'] } });
    const audits = await testDb.db.select().from(auditLog).where(and(eq(auditLog.courseId, course.id), eq(auditLog.action, 'settings.portal')));
    expect(audits).toHaveLength(1);
    expect(audits[0]?.summary).not.toContain('Hello');
  });

  it('publishItemForEmail publishes an item of this course and refuses a foreign one', async () => {
    const { course, hiddenItemId, foreignItem } = await setup();
    expect(await publishItemForEmail({ courseId: course.id, itemId: foreignItem })).toEqual({ ok: false, error: 'Not found.' });
    expect(await publishItemForEmail({ courseId: course.id, itemId: hiddenItemId })).toEqual({ ok: true, data: { published: true } });
    const [row] = await testDb.db.select({ p: items.published }).from(items).where(eq(items.id, hiddenItemId));
    expect(row?.p).toBe(true);
  });

  it('sendMarksBatch emails marks without the class average and skips students without an email', async () => {
    const { course, roster, itemId, hiddenItemId, foreign } = await setup();
    const ids = roster.map((r) => r.id);
    await enterMarks(itemId, ids.slice(0, 4));

    const result = await sendMarksBatch({ courseId: course.id, itemId, enrollmentIds: ids });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.results.map((r) => [r.name, r.ok, r.skipped ?? false])).toEqual([
      ['Student 1', true, false],
      ['Student 2', true, false],
      ['Student 3', true, false],
      ['Student 4', true, false],
      ['Student 5', false, true],
    ]);
    const messages = sentMessages();
    expect(messages).toHaveLength(4);
    const fourth = messages.find((m) => m.text.includes('Hi Student 4'));
    expect(fourth?.text).toContain('Your mark: 9 out of 10');
    expect(fourth?.text).not.toContain('Class average');
    expect(fourth?.text).toContain('https://portal.example.test/me/');
    expect(fourth?.to).toMatch(/^s4\./);

    // Even with enough marks for an average and the portal showing averages, the email never includes it.
    vi.mocked(sendMany).mockClear();
    const fifth = roster[4];
    if (!fifth) throw new Error('missing');
    await enterMarks(itemId, [fifth.id]);
    await sendMarksBatch({ courseId: course.id, itemId, enrollmentIds: ids.slice(0, 1) });
    expect(sentMessages()[0]?.text).not.toMatch(/average/i);
    expect(sentMessages()[0]?.html).not.toMatch(/average/i);

    // Unpublished items and foreign ids are refused.
    expect(await sendMarksBatch({ courseId: course.id, itemId: hiddenItemId, enrollmentIds: ids.slice(0, 1) })).toEqual({ ok: false, error: 'Publish this item before emailing marks.' });
    expect(await sendMarksBatch({ courseId: course.id, itemId, enrollmentIds: [foreign.id] })).toEqual({ ok: false, error: 'Not found.' });
  });

  it('publishItemsForEmail publishes items of this course and refuses a foreign one', async () => {
    const { course, itemId, hiddenItemId, foreignItem } = await setup();
    expect(await publishItemsForEmail({ courseId: course.id, itemIds: [hiddenItemId, foreignItem] })).toEqual({ ok: false, error: 'Not found.' });
    const [before] = await testDb.db.select({ p: items.published }).from(items).where(eq(items.id, hiddenItemId));
    expect(before?.p).toBe(false);
    expect(await publishItemsForEmail({ courseId: course.id, itemIds: [hiddenItemId, itemId, hiddenItemId] })).toEqual({ ok: true, data: { published: 2 } });
    const [after] = await testDb.db.select({ p: items.published }).from(items).where(eq(items.id, hiddenItemId));
    expect(after?.p).toBe(true);
  });

  it('sendComponentMarksBatch emails the published items, the total and the weighted score', async () => {
    const { course, roster, componentId, itemId, hiddenItemId, foreignComponent, foreign } = await setup();
    const ids = roster.map((r) => r.id);
    await enterMarks(itemId, ids.slice(0, 4));
    await enterMarks(hiddenItemId, ids.slice(0, 1));

    const result = await sendComponentMarksBatch({ courseId: course.id, componentId, enrollmentIds: ids.slice(0, 2) });
    expect(result.ok).toBe(true);
    const first = sentMessages().find((m) => m.text.includes('Hi Student 1'));
    expect(first?.subject).toContain('Quiz marks');
    // Quiz 1 is out of 10 and the unpublished quiz adds 10 more, so 6 marks are 6 of 20 and weigh 3 of 10.
    expect(first?.text).toContain('Item | Mark\nQuiz 1 | 6 out of 10\n\nTotal: 6 out of 20\nWeighted: 3 out of 10');
    expect(first?.text).not.toContain('Secret quiz');
    expect(first?.text).not.toMatch(/average/i);

    const finalId = newId();
    await testDb.db.insert(components).values({ id: finalId, courseId: course.id, name: 'Final', weight: 40, aggregation: 'sum', position: 2 });
    await testDb.db.insert(items).values({ id: newId(), courseId: course.id, componentId: finalId, name: 'Final Q1', maxMarks: 20, published: false, position: 3 });
    expect(await sendComponentMarksBatch({ courseId: course.id, componentId: finalId, enrollmentIds: ids.slice(0, 1) })).toEqual({
      ok: false,
      error: 'Publish an item of Final before emailing its marks.',
    });
    expect(await sendComponentMarksBatch({ courseId: course.id, componentId: foreignComponent, enrollmentIds: ids.slice(0, 1) })).toEqual({ ok: false, error: 'Not found.' });
    expect(await sendComponentMarksBatch({ courseId: course.id, componentId, enrollmentIds: [foreign.id] })).toEqual({ ok: false, error: 'Not found.' });
  });

  it('marks a blank mark as Not entered and skips withdrawn students', async () => {
    const { course, roster, itemId } = await setup();
    const [first, second] = roster;
    if (!first || !second) throw new Error('missing');
    await enterMarks(itemId, [first.id]);
    await testDb.db.update(enrollments).set({ status: 'withdrawn' }).where(eq(enrollments.id, second.id));
    const result = await sendMarksBatch({ courseId: course.id, itemId, enrollmentIds: [first.id, second.id, roster[2]?.id ?? ''] });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.results[1]).toMatchObject({ name: 'Student 2', ok: false, skipped: true, error: 'Withdrawn.' });
    const blank = sentMessages().find((m) => m.text.includes('Hi Student 3'));
    expect(blank?.text).toContain('Your mark: Not entered');
  });

  it('sendReportBatch includes published items only', async () => {
    const { course, roster, itemId } = await setup();
    const first = roster[0];
    if (!first) throw new Error('missing');
    await enterMarks(itemId, [first.id]);
    const result = await sendReportBatch({ courseId: course.id, enrollmentIds: [first.id] });
    expect(result.ok).toBe(true);
    const text = sentMessages()[0]?.text ?? '';
    expect(text).toContain('Quiz 1');
    expect(text).not.toContain('Secret quiz');
  });

  it('sendAttendanceWarningBatch emails only students below the threshold', async () => {
    const { owner, course, roster } = await setup();
    const [low, fine] = roster;
    if (!low || !fine) throw new Error('missing');
    for (const [index, date] of ['2026-09-06', '2026-09-08'].entries()) {
      const sessionId = newId();
      await testDb.db.insert(classSessions).values({ id: sessionId, courseId: course.id, date, label: `Lec-${index + 1}`, counts: true, position: index + 1 });
      await testDb.db.insert(attendance).values([
        { sessionId, enrollmentId: low.id, statusKey: 'A', updatedBy: owner.id },
        { sessionId, enrollmentId: fine.id, statusKey: 'P', updatedBy: owner.id },
      ]);
    }
    const result = await sendAttendanceWarningBatch({ courseId: course.id, enrollmentIds: [low.id, fine.id] });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.results[0]).toMatchObject({ name: 'Student 1', ok: true });
    expect(result.data.results[1]).toMatchObject({ name: 'Student 2', ok: false, skipped: true });
    expect(sentMessages()).toHaveLength(1);
    expect(sentMessages()[0]?.subject).toContain('attendance warning');
  });

  it('uses the saved templates, banner and footer for marks, report and attendance emails', async () => {
    const { owner, course, roster, itemId } = await setup();
    const [low, fine] = roster;
    if (!low || !fine) throw new Error('missing');
    await enterMarks(itemId, [low.id, fine.id]);
    for (const [index, date] of ['2026-09-06', '2026-09-08'].entries()) {
      const sessionId = newId();
      await testDb.db.insert(classSessions).values({ id: sessionId, courseId: course.id, date, label: `Lec-${index + 1}`, counts: true, position: index + 1 });
      await testDb.db.insert(attendance).values([
        { sessionId, enrollmentId: low.id, statusKey: 'A', updatedBy: owner.id },
        { sessionId, enrollmentId: fine.id, statusKey: 'P', updatedBy: owner.id },
      ]);
    }
    await testDb.db.insert(appSettings).values({
      key: 'email_templates',
      updatedAt: new Date(),
      value: {
        header: 'Dr. Example class',
        footer: 'Do not reply.',
        marks: { subject: 'Custom {item} for {course_code}', body: 'Hello {first_name}, your result is {mark}.' },
        report: { subject: 'Custom report {student_id}', body: 'Report for {name}\n\n{details}\n\n{button}' },
        attendance: { subject: 'Custom warning', body: 'Attendance {percent} of {threshold}. {can_miss}\n\n{button}' },
      },
    });

    await sendMarksBatch({ courseId: course.id, itemId, enrollmentIds: [low.id] });
    let message = sentMessages()[0];
    expect(message?.subject).toBe('Custom Quiz 1 for CSE220');
    expect(message?.text).toContain('Hello Student, your result is 6 out of 10.');
    // The marks rows are never lost: the details block is added at the end.
    expect(message?.text).toContain('Your mark: 6 out of 10');
    expect(message?.html).toContain('Dr. Example class');
    expect(message?.text).toContain('Do not reply.');
    expect(message?.html).not.toMatch(/BRAC|University/);

    vi.mocked(sendMany).mockClear();
    await sendReportBatch({ courseId: course.id, enrollmentIds: [low.id] });
    message = sentMessages()[0];
    expect(message?.subject).toMatch(/^Custom report P/);
    expect(message?.text).toContain('Report for Student 1');
    expect(message?.text).toContain('Quiz 1 | 6 out of 10');

    vi.mocked(sendMany).mockClear();
    await sendAttendanceWarningBatch({ courseId: course.id, enrollmentIds: [low.id, fine.id] });
    expect(sentMessages()).toHaveLength(1);
    expect(sentMessages()[0]?.subject).toBe('Custom warning');
    expect(sentMessages()[0]?.text).toContain('Attendance 0% of 70%.');
  });

  it('ignores a damaged template setting and sends the default wording', async () => {
    const { course, roster, itemId } = await setup();
    const first = roster[0];
    if (!first) throw new Error('missing');
    await enterMarks(itemId, [first.id]);
    await testDb.db.insert(appSettings).values({ key: 'email_templates', updatedAt: new Date(), value: { marks: { subject: 'Hi {broken}', body: 5 }, header: 7 } });
    await sendMarksBatch({ courseId: course.id, itemId, enrollmentIds: [first.id] });
    expect(sentMessages()[0]?.subject).toBe('CSE220 section 1: Quiz 1 marks');
    expect(sentMessages()[0]?.text).toContain('Sent from Course Portal.');
  });

  it('sendInvitesBatch issues passwords, skips students who have one and never returns a password', async () => {
    const { course, roster } = await setup();
    const [first, second] = roster;
    if (!first || !second) throw new Error('missing');
    await testDb.db
      .update(students)
      .set({ passwordHash: 'existing-hash' })
      .where(eq(students.id, (await testDb.db.select({ id: enrollments.studentId }).from(enrollments).where(eq(enrollments.id, second.id)))[0]?.id ?? ''));

    const result = await sendInvitesBatch({ courseId: course.id, enrollmentIds: [first.id, second.id], onlyWithoutPassword: true });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.results).toEqual([
      { enrollmentId: first.id, name: 'Student 1', ok: true },
      { enrollmentId: second.id, name: 'Student 2', ok: false, error: 'Already has a password.', retryable: false, skipped: true },
    ]);
    expect(JSON.stringify(result)).not.toMatch(/password"/i);
    const messages = sentMessages();
    expect(messages).toHaveLength(1);
    expect(messages[0]?.text).toMatch(/Password: [a-z]{5}-\d{5}/);
    const [row] = await testDb.db.select({ hash: students.passwordHash }).from(students).innerJoin(enrollments, eq(enrollments.studentId, students.id)).where(eq(enrollments.id, first.id));
    expect(row?.hash).toMatch(/^scrypt\$/);

    // The audit rows carry counts only.
    const audits = await testDb.db.select().from(auditLog).where(and(eq(auditLog.courseId, course.id), eq(auditLog.action, 'portal.invites')));
    expect(audits[0]?.summary).toContain('"sent":1');
    expect(audits[0]?.summary).not.toMatch(/[a-z]{5}-\d{5}/);

    // Replacing every password is allowed when asked for.
    const again = await sendInvitesBatch({ courseId: course.id, enrollmentIds: [second.id], onlyWithoutPassword: false });
    expect(again.ok && again.data.results[0]?.ok).toBe(true);
  });

  it('refuses every send when email is not set up', async () => {
    const { course, roster, itemId } = await setup();
    pointAppAtDb(testDb.url);
    delete process.env.SMTP_HOST;
    delete process.env.APP_URL;
    const ids = roster.slice(0, 1).map((r) => r.id);
    const expected = { ok: false, error: 'Email is not set up.' };
    expect(await sendInvitesBatch({ courseId: course.id, enrollmentIds: ids, onlyWithoutPassword: true })).toEqual(expected);
    expect(await sendMarksBatch({ courseId: course.id, itemId, enrollmentIds: ids })).toEqual(expected);
    expect(await sendReportBatch({ courseId: course.id, enrollmentIds: ids })).toEqual(expected);
    expect(await sendAttendanceWarningBatch({ courseId: course.id, enrollmentIds: ids })).toEqual(expected);
    expect(sentMessages()).toHaveLength(0);
  });

  it('rejects more than 8 recipients in one call', async () => {
    const { course, roster } = await setup();
    const ids = Array.from({ length: 9 }, (_, i) => roster[0]?.id ?? String(i));
    const result = await sendReportBatch({ courseId: course.id, enrollmentIds: ids });
    expect(result.ok).toBe(false);
  });
});
