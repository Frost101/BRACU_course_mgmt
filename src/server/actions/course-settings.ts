'use server';

import { and, eq, ne } from 'drizzle-orm';
import { auditStmt, audit } from '@/lib/audit';
import { getDb } from '@/lib/db';
import { deleteCourseStmts } from '@/lib/db/deletes';
import { courses } from '@/lib/db/schema';
import { runBatch } from '@/lib/db/writes';
import { fail, ok } from '@/lib/result';
import { routes } from '@/lib/routes';
import { attendanceSettingsSchema, gradingSettingsSchema } from '@/lib/settings/course-settings';
import { normalizeCourseCode, normalizeSemester } from '@/lib/students';
import {
  courseIdSchema,
  deleteCourseSchema,
  removeAttendanceStatusSchema,
  saveAttendanceSettingsSchema,
  saveGradingSettingsSchema,
  summarizeIssues,
  updateCourseInfoSchema,
} from '@/lib/validation/settings';
import { courseAction } from '@/server/action-kit';
import { attendanceStatusUsage, courseDataCounts } from '@/components/settings/course-counts';
import { remapAttendanceStatus, saveCourseSettingsSection } from '@/server/services/course-settings';

export const updateCourseInfo = courseAction('manage', updateCourseInfoSchema, async ({ input, staff, course }) => {
  const next = {
    code: normalizeCourseCode(input.code),
    title: input.title,
    section: input.section,
    semester: normalizeSemester(`${input.season} ${input.year}`),
    department: input.department,
    facultyName: input.facultyName,
  };
  const db = getDb();
  const clash = await db
    .select({ id: courses.id })
    .from(courses)
    .where(
      and(
        eq(courses.code, next.code),
        eq(courses.section, next.section),
        eq(courses.semester, next.semester),
        ne(courses.id, input.courseId),
      ),
    )
    .limit(1);
  if (clash.length > 0) return fail('That course already exists.', { code: 'That course already exists.' });

  const changed = (Object.keys(next) as Array<keyof typeof next>).filter((field) => course[field] !== next[field]);
  if (changed.length === 0) return ok(null);
  await runBatch(db, [
    db.update(courses).set({ ...next, updatedAt: new Date() }).where(eq(courses.id, input.courseId)),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'course.info',
      summary: JSON.stringify({ changed, code: next.code, section: next.section, semester: next.semester }),
    }),
  ]);
  return ok(null);
});

export const saveAttendanceSettings = courseAction('manage', saveAttendanceSettingsSchema, async ({ input, staff, settings }) => {
  const parsed = attendanceSettingsSchema.safeParse(input.attendance);
  if (!parsed.success) {
    const { message, fieldErrors } = summarizeIssues(parsed.error);
    return fail(message, fieldErrors);
  }
  const value = parsed.data;

  // A status that records still use can only go through removeAttendanceStatus, which remaps them.
  const keptKeys = new Set(value.statuses.map((status) => status.key));
  const dropped = settings.attendance.statuses.filter((status) => !keptKeys.has(status.key));
  if (dropped.length > 0) {
    const usage = await attendanceStatusUsage(input.courseId);
    const inUse = dropped.find((status) => (usage[status.key] ?? 0) > 0);
    if (inUse) {
      return fail(`Status ${inUse.code} is used by attendance records. Delete it again and pick a replacement.`);
    }
  }

  const saved = await saveCourseSettingsSection(input.courseId, 'attendance', value);
  if (!saved.ok) return saved;
  await audit({
    courseId: input.courseId,
    actorType: 'staff',
    actorId: staff.id,
    action: 'settings.attendance',
    summary: JSON.stringify({
      statuses: value.statuses.map((status) => status.code),
      denominator: value.denominator,
      plannedClasses: value.plannedClasses,
      roundingStep: value.roundingStep,
      roundingMode: value.roundingMode,
      threshold: value.threshold,
    }),
  });
  return ok(null);
});

export const removeAttendanceStatus = courseAction('manage', removeAttendanceStatusSchema, async ({ input, staff, settings }) => {
  const current = settings.attendance;
  const status = current.statuses.find((candidate) => candidate.key === input.key);
  if (!status) return fail('That status is already gone.');
  if (current.statuses.length <= 1) return fail('Keep at least one status.');

  const usage = await attendanceStatusUsage(input.courseId);
  const used = usage[input.key] ?? 0;
  const isPresentOrAbsent = current.presentKey === input.key || current.absentKey === input.key;
  let replacement: string | null = null;
  if (used > 0 || isPresentOrAbsent) {
    if (input.replacementKey === null) return fail('Pick a replacement status.', { replacementKey: 'Pick a replacement status.' });
    if (input.replacementKey === input.key || !current.statuses.some((candidate) => candidate.key === input.replacementKey)) {
      return fail('Pick a replacement status.', { replacementKey: 'Pick a different status.' });
    }
    replacement = input.replacementKey;
  }

  // Records move first: if the save below failed, the records would still point at a status that exists.
  const remapped = replacement === null ? 0 : await remapAttendanceStatus(input.courseId, input.key, replacement);
  const next = {
    ...current,
    statuses: current.statuses.filter((candidate) => candidate.key !== input.key),
    presentKey: current.presentKey === input.key && replacement !== null ? replacement : current.presentKey,
    absentKey: current.absentKey === input.key && replacement !== null ? replacement : current.absentKey,
  };
  const saved = await saveCourseSettingsSection(input.courseId, 'attendance', next);
  if (!saved.ok) return saved;
  await audit({
    courseId: input.courseId,
    actorType: 'staff',
    actorId: staff.id,
    action: 'settings.attendance_status_removed',
    summary: JSON.stringify({ removed: status.code, replacedWith: replacement, recordsMoved: remapped }),
  });
  return ok({ recordsMoved: remapped });
});

export const saveGradingSettings = courseAction('manage', saveGradingSettingsSchema, async ({ input, staff }) => {
  const parsed = gradingSettingsSchema.safeParse(input.grading);
  if (!parsed.success) {
    const { message, fieldErrors } = summarizeIssues(parsed.error);
    return fail(message, fieldErrors);
  }
  const value = parsed.data;
  const saved = await saveCourseSettingsSection(input.courseId, 'grading', value);
  if (!saved.ok) return saved;
  await audit({
    courseId: input.courseId,
    actorType: 'staff',
    actorId: staff.id,
    action: 'settings.grading',
    summary: JSON.stringify({
      letters: value.scale.map((row) => row.letter),
      roundTotal: value.roundTotal,
      noBumpThresholds: value.noBumpThresholds,
      capTotal: value.capTotal,
    }),
  });
  return ok(null);
});

export const archiveCourse = courseAction('manage', courseIdSchema, async ({ input, staff, course }) => {
  const db = getDb();
  await runBatch(db, [
    db.update(courses).set({ archived: true, updatedAt: new Date() }).where(eq(courses.id, input.courseId)),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'course.archive',
      summary: JSON.stringify({ code: course.code, section: course.section, semester: course.semester }),
    }),
  ]);
  return ok(null);
});

export const unarchiveCourse = courseAction(
  'manage',
  courseIdSchema,
  async ({ input, staff, course }) => {
    const db = getDb();
    await runBatch(db, [
      db.update(courses).set({ archived: false, updatedAt: new Date() }).where(eq(courses.id, input.courseId)),
      auditStmt(db, {
        courseId: input.courseId,
        actorType: 'staff',
        actorId: staff.id,
        action: 'course.unarchive',
        summary: JSON.stringify({ code: course.code, section: course.section, semester: course.semester }),
      }),
    ]);
    return ok(null);
  },
  { allowArchived: true },
);

export const deleteCourse = courseAction(
  'manage',
  deleteCourseSchema,
  async ({ input, staff, course }) => {
    if (input.confirmCode !== course.code) {
      return fail('Type the course code to confirm.', { confirmCode: 'Type the course code to confirm.' });
    }
    const counts = await courseDataCounts(input.courseId);
    const db = getDb();
    // The audit row has no course id, so it survives the delete and names what was removed.
    await runBatch(db, [
      ...deleteCourseStmts(db, input.courseId),
      auditStmt(db, {
        courseId: null,
        actorType: 'staff',
        actorId: staff.id,
        action: 'course.delete',
        summary: JSON.stringify({
          code: course.code,
          section: course.section,
          semester: course.semester,
          students: counts.students,
          marks: counts.marks,
          attendance: counts.attendance,
          sessions: counts.sessions,
        }),
      }),
    ]);
    return ok({ redirectTo: routes.dashboard() });
  },
  { allowArchived: true },
);
