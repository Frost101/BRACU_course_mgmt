'use server';

import { and, eq, inArray, sql } from 'drizzle-orm';
import { audit, auditStmt } from '@/lib/audit';
import { getDb } from '@/lib/db';
import { adjustments, enrollments, items, students } from '@/lib/db/schema';
import { runBatch } from '@/lib/db/writes';
import { renderStudentEmail, type CourseInfo } from '@/lib/email-templates/render';
import { getEnv } from '@/lib/env';
import { fail, ok } from '@/lib/result';
import {
  makeAdjustmentsVisibleSchema,
  publishItemForEmailSchema,
  savePortalSettingsSchema,
  sendAttendanceWarningBatchSchema,
  sendInvitesBatchSchema,
  sendMarksBatchSchema,
  sendReportBatchSchema,
  type SendBatchData,
  type SendRow,
} from '@/lib/validation/portal';
import { courseAction } from '@/server/action-kit';
import { computeBundle, loadCourseBundle, type CourseBundle } from '@/server/queries/course-bundle';
import { buildStudentView, MIN_MARKS_FOR_AVERAGE } from '@/server/queries/student-view';
import { assertCourseRefs } from '@/server/scope';
import { saveCourseSettingsSection } from '@/server/services/course-settings';
import { loadEmailTemplates } from '@/server/services/email-templates';
import { issueStudentPasswords, sendCredentialsEmails, CredentialsError } from '@/server/services/credentials';
import { countRows, deliver, portalLink, sendingBlocker, type Recipient } from '@/server/services/portal-email';

const NOT_FOUND = 'Not found.';

function courseInfoOf(course: CourseInfo): CourseInfo {
  return { code: course.code, title: course.title, section: course.section, semester: course.semester };
}

function recipientsOf(bundle: CourseBundle): Map<string, Recipient> {
  return new Map(
    bundle.students.map((s) => [
      s.enrollmentId,
      { enrollmentId: s.enrollmentId, studentId: s.studentId, studentCode: s.studentCode, name: s.name, email: s.email, status: s.status },
    ]),
  );
}

export const savePortalSettings = courseAction('manage', savePortalSettingsSchema, async ({ input, staff, settings }) => {
  const { courseId, ...next } = input;
  if (next.showGrade && !settings.portal.showGrade) {
    const [row] = await getDb()
      .select({ n: sql<number>`count(*)` })
      .from(adjustments)
      .where(and(eq(adjustments.courseId, courseId), eq(adjustments.visibleToStudent, false)));
    if (Number(row?.n ?? 0) > 0) {
      const message = 'Some adjustments are hidden from students. Make them visible before showing final grades.';
      return fail(message, { showGrade: message });
    }
  }
  const saved = await saveCourseSettingsSection(courseId, 'portal', next);
  if (!saved.ok) return saved;
  const before: Record<string, unknown> = { ...settings.portal };
  const changed = Object.entries(next)
    .filter(([key, value]) => before[key] !== value)
    .map(([key]) => key);
  await audit({
    courseId,
    actorType: 'staff',
    actorId: staff.id,
    action: 'settings.portal',
    summary: JSON.stringify({ changed }),
  });
  return ok({ changed });
});

export const makeAdjustmentsVisible = courseAction('manage', makeAdjustmentsVisibleSchema, async ({ input, staff }) => {
  const ids = [...new Set(input.adjustmentIds)];
  if (!(await assertCourseRefs(input.courseId, { adjustmentIds: ids }))) return fail(NOT_FOUND);
  const db = getDb();
  await runBatch(db, [
    db
      .update(adjustments)
      .set({ visibleToStudent: true })
      .where(and(eq(adjustments.courseId, input.courseId), inArray(adjustments.id, ids))),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'adjustment.visible',
      summary: JSON.stringify({ count: ids.length }),
    }),
  ]);
  return ok({ count: ids.length });
});

export const publishItemForEmail = courseAction('manage', publishItemForEmailSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, { itemIds: [input.itemId] }))) return fail(NOT_FOUND);
  const db = getDb();
  const [current] = await db
    .select({ name: items.name })
    .from(items)
    .where(and(eq(items.courseId, input.courseId), eq(items.id, input.itemId)))
    .limit(1);
  if (!current) return fail(NOT_FOUND);
  await runBatch(db, [
    db
      .update(items)
      .set({ published: true })
      .where(and(eq(items.courseId, input.courseId), eq(items.id, input.itemId))),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'item.publish',
      summary: JSON.stringify({ item: current.name, via: 'email' }),
    }),
  ]);
  return ok({ published: true });
});

export const sendInvitesBatch = courseAction(
  'manage',
  sendInvitesBatchSchema,
  async ({ input, staff }) => {
    const ids = [...new Set(input.enrollmentIds)];
    if (!(await assertCourseRefs(input.courseId, { enrollmentIds: ids }))) return fail(NOT_FOUND);
    const blocker = sendingBlocker();
    if (blocker !== null) return fail(blocker);

    const rows = await getDb()
      .select({
        enrollmentId: enrollments.id,
        name: students.name,
        email: students.email,
        status: enrollments.status,
        hasPassword: sql<number>`(${students.passwordHash} is not null)`,
      })
      .from(enrollments)
      .innerJoin(students, eq(students.id, enrollments.studentId))
      .where(and(eq(enrollments.courseId, input.courseId), inArray(enrollments.id, ids)));
    const byId = new Map(rows.map((row) => [row.enrollmentId, row]));

    const results = new Map<string, SendRow>();
    const eligible: string[] = [];
    for (const id of ids) {
      const row = byId.get(id);
      if (!row) {
        results.set(id, { enrollmentId: id, name: '', ok: false, error: NOT_FOUND, retryable: false, skipped: true });
        continue;
      }
      const skip = (reason: string) =>
        results.set(id, { enrollmentId: id, name: row.name, ok: false, error: reason, retryable: false, skipped: true });
      if (row.status !== 'active') skip('Withdrawn.');
      else if (row.email === null) skip('No email on file.');
      else if (input.onlyWithoutPassword && Number(row.hasPassword) === 1) skip('Already has a password.');
      else eligible.push(id);
    }

    if (eligible.length > 0) {
      try {
        const issued = await issueStudentPasswords(input.courseId, eligible, { staffId: staff.id });
        const sent = await sendCredentialsEmails(input.courseId, issued, { staffId: staff.id });
        for (const result of sent) {
          const name = byId.get(result.enrollmentId)?.name ?? '';
          results.set(
            result.enrollmentId,
            result.ok
              ? { enrollmentId: result.enrollmentId, name, ok: true }
              : { enrollmentId: result.enrollmentId, name, ok: false, error: result.error, retryable: result.retryable === true },
          );
        }
      } catch (error) {
        if (error instanceof CredentialsError) return fail(error.message);
        throw error;
      }
    }

    const out = ids.flatMap((id) => {
      const row = results.get(id);
      return row ? [row] : [];
    });
    await audit({
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'portal.invites',
      summary: JSON.stringify({ requested: ids.length, ...countRows(out) }),
    });
    return ok<SendBatchData>({ results: out });
  },
  { revalidate: false },
);

export const sendMarksBatch = courseAction(
  'manage',
  sendMarksBatchSchema,
  async ({ input, staff }) => {
    if (!(await assertCourseRefs(input.courseId, { enrollmentIds: input.enrollmentIds, itemIds: [input.itemId] }))) {
      return fail(NOT_FOUND);
    }
    const blocker = sendingBlocker();
    const link = portalLink(input.courseId);
    if (blocker !== null || link === null) return fail(blocker ?? 'Email links are not set up. Set APP_URL.');

    const bundle = await loadCourseBundle(input.courseId);
    const item = bundle.items.find((i) => i.id === input.itemId);
    if (!item) return fail(NOT_FOUND);
    if (!item.published) return fail('Publish this item before emailing marks.');

    const { grades } = computeBundle(bundle, 'staff');
    const stat = grades.itemStats[item.id];
    const classAverage =
      bundle.settings.portal.showClassAverage && stat !== undefined && stat.count >= MIN_MARKS_FOR_AVERAGE ? stat.avg : null;
    const scores = new Map(bundle.marks.filter((m) => m.itemId === item.id).map((m) => [m.enrollmentId, m.score]));
    const course = courseInfoOf(bundle.course);
    const templates = await loadEmailTemplates();

    const results = await deliver(input.courseId, 'marks', input.enrollmentIds, recipientsOf(bundle), (recipient) =>
      renderStudentEmail(
        {
          kind: 'marks',
          name: recipient.name,
          studentCode: recipient.studentCode,
          course,
          facultyName: bundle.course.facultyName,
          itemName: item.name,
          score: scores.get(recipient.enrollmentId) ?? null,
          max: item.maxMarks,
          classAverage,
          link,
        },
        templates,
      ),
    );
    await audit({
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'portal.marks_email',
      summary: JSON.stringify({ item: item.name, requested: input.enrollmentIds.length, ...countRows(results) }),
    });
    return ok<SendBatchData>({ results });
  },
  { revalidate: false },
);

export const sendReportBatch = courseAction(
  'manage',
  sendReportBatchSchema,
  async ({ input, staff }) => {
    if (!(await assertCourseRefs(input.courseId, { enrollmentIds: input.enrollmentIds }))) return fail(NOT_FOUND);
    const blocker = sendingBlocker();
    const link = portalLink(input.courseId);
    if (blocker !== null || link === null) return fail(blocker ?? 'Email links are not set up. Set APP_URL.');

    const bundle = await loadCourseBundle(input.courseId);
    const course = courseInfoOf(bundle.course);
    const templates = await loadEmailTemplates();

    const results = await deliver(input.courseId, 'report', input.enrollmentIds, recipientsOf(bundle), (recipient) => {
      // Only what the student portal would show this student goes into the email.
      const view = buildStudentView(bundle, recipient.enrollmentId, { institutionName: getEnv().institutionName });
      if (view === null) return 'Not found.';
      const summary = view.attendance?.summary;
      return renderStudentEmail(
        {
          kind: 'report',
          name: recipient.name,
          studentCode: recipient.studentCode,
          course,
          facultyName: bundle.course.facultyName,
          attendance: summary
            ? {
                percent: summary.percent,
                remark: summary.band?.label ?? null,
                attended: summary.credit,
                held: summary.denominator,
              }
            : null,
          marks: view.components.flatMap((component) =>
            component.items.map((item) => ({ item: item.name, score: item.score, max: item.maxMarks })),
          ),
          link,
        },
        templates,
      );
    });
    await audit({
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'portal.report_email',
      summary: JSON.stringify({ requested: input.enrollmentIds.length, ...countRows(results) }),
    });
    return ok<SendBatchData>({ results });
  },
  { revalidate: false },
);

export const sendAttendanceWarningBatch = courseAction(
  'manage',
  sendAttendanceWarningBatchSchema,
  async ({ input, staff }) => {
    if (!(await assertCourseRefs(input.courseId, { enrollmentIds: input.enrollmentIds }))) return fail(NOT_FOUND);
    const blocker = sendingBlocker();
    const link = portalLink(input.courseId);
    if (blocker !== null || link === null) return fail(blocker ?? 'Email links are not set up. Set APP_URL.');

    const bundle = await loadCourseBundle(input.courseId);
    const { attendance } = computeBundle(bundle, 'staff');
    const course = courseInfoOf(bundle.course);
    const templates = await loadEmailTemplates();

    const results = await deliver(input.courseId, 'attendance', input.enrollmentIds, recipientsOf(bundle), (recipient) => {
      const summary = attendance.students[recipient.enrollmentId];
      if (summary === undefined || !summary.belowThreshold) return 'Attendance is not below the limit.';
      return renderStudentEmail(
        {
          kind: 'attendance',
          name: recipient.name,
          studentCode: recipient.studentCode,
          course,
          facultyName: bundle.course.facultyName,
          percent: summary.percent,
          threshold: bundle.settings.attendance.threshold,
          canStillMiss: summary.canStillMiss,
          link,
        },
        templates,
      );
    });
    await audit({
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'portal.attendance_email',
      summary: JSON.stringify({ requested: input.enrollmentIds.length, ...countRows(results) }),
    });
    return ok<SendBatchData>({ results });
  },
  { revalidate: false },
);
