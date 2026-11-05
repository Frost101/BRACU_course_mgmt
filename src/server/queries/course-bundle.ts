import 'server-only';
import { cache } from 'react';
import { eq, sql } from 'drizzle-orm';
import { todayISO } from '@/lib/dates';
import { getDb } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { adjustments, attendance, classSessions, components, courses, enrollments, integrityCases, items, marks, students } from '@/lib/db/schema';
import { computeAttendance, type AttendanceResult, type ARecord, type ASession } from '@/lib/attendance';
import {
  computeCourseResults,
  type Audience,
  type CourseResults,
  type GAdjustment,
  type GComponent,
  type GItem,
  type GMark,
} from '@/lib/grading';
import { parseCourseSettings, type CourseSettings } from '@/lib/settings/course-settings';

export type BundleStudent = {
  enrollmentId: string;
  studentId: string;
  studentCode: string;
  name: string;
  email: string | null;
  serial: number | null;
  status: 'active' | 'withdrawn';
  specialGrade: 'I' | 'P' | null;
  note: string | null;
  hasPassword: boolean;
  lastLoginAt: number | null;
};

export type CourseBundle = {
  course: {
    id: string;
    code: string;
    title: string;
    section: string;
    semester: string;
    department: string;
    facultyName: string;
    archived: boolean;
    createdAt: number;
    updatedAt: number;
  };
  settings: CourseSettings;
  students: BundleStudent[];
  components: GComponent[];
  items: Array<GItem & { coTag: string | null; date: string | null }>;
  marks: GMark[];
  sessions: Array<ASession & { topic: string | null }>;
  attendance: ARecord[];
  adjustments: Array<
    GAdjustment & {
      reason: string;
      integrityCaseId: string | null;
      createdAt: number;
      createdBy: string | null;
      /** YYYY-MM-DD: the date the teacher chose, or the day it was created (APP_TIMEZONE) for older rows. */
      date: string;
    }
  >;
  integrityCases: Array<{
    id: string;
    enrollmentId: string;
    itemId: string | null;
    title: string;
    similarity: number | null;
    aiPercent: number | null;
    link: string | null;
    status: 'open' | 'penalized' | 'cleared';
    penaltyPoints: number | null;
    penaltyComponentId: string | null;
    note: string | null;
    createdAt: number;
    updatedAt: number;
  }>;
};

async function load(courseId: string): Promise<CourseBundle> {
  const db = getDb();
  const [courseRows, enrollmentRows, componentRows, itemRows, markRows, sessionRows, attendanceRows, adjustmentRows, caseRows] =
    await db.batch([
      db
        .select({
          id: courses.id,
          code: courses.code,
          title: courses.title,
          section: courses.section,
          semester: courses.semester,
          department: courses.department,
          facultyName: courses.facultyName,
          settings: courses.settings,
          archived: courses.archived,
          createdAt: courses.createdAt,
          updatedAt: courses.updatedAt,
        })
        .from(courses)
        .where(eq(courses.id, courseId)),
      // The password hash never leaves the database: only whether one exists.
      db
        .select({
          enrollmentId: enrollments.id,
          studentId: students.id,
          studentCode: students.studentCode,
          name: students.name,
          email: students.email,
          serial: enrollments.serial,
          status: enrollments.status,
          specialGrade: enrollments.specialGrade,
          note: enrollments.note,
          hasPassword: sql<number>`(${students.passwordHash} is not null)`,
          lastLoginAt: students.lastLoginAt,
        })
        .from(enrollments)
        .innerJoin(students, eq(students.id, enrollments.studentId))
        .where(eq(enrollments.courseId, courseId))
        .orderBy(sql`${enrollments.serial} is null`, enrollments.serial, students.studentCode),
      db
        .select({
          id: components.id,
          name: components.name,
          weight: components.weight,
          aggregation: components.aggregation,
          bestN: components.bestN,
          capAtWeight: components.capAtWeight,
          decimals: components.decimals,
          position: components.position,
        })
        .from(components)
        .where(eq(components.courseId, courseId))
        .orderBy(components.position, components.createdAt, components.id),
      db
        .select({
          id: items.id,
          componentId: items.componentId,
          name: items.name,
          maxMarks: items.maxMarks,
          kind: items.kind,
          published: items.published,
          position: items.position,
          coTag: items.coTag,
          date: items.date,
        })
        .from(items)
        .where(eq(items.courseId, courseId))
        .orderBy(items.position, items.createdAt, items.id),
      db
        .select({ itemId: marks.itemId, enrollmentId: marks.enrollmentId, score: marks.score })
        .from(marks)
        .innerJoin(items, eq(items.id, marks.itemId))
        .where(eq(items.courseId, courseId)),
      db
        .select({
          id: classSessions.id,
          date: classSessions.date,
          label: classSessions.label,
          counts: classSessions.counts,
          position: classSessions.position,
          topic: classSessions.topic,
        })
        .from(classSessions)
        .where(eq(classSessions.courseId, courseId))
        .orderBy(classSessions.date, classSessions.position, classSessions.id),
      db
        .select({ sessionId: attendance.sessionId, enrollmentId: attendance.enrollmentId, statusKey: attendance.statusKey })
        .from(attendance)
        .innerJoin(classSessions, eq(classSessions.id, attendance.sessionId))
        .where(eq(classSessions.courseId, courseId)),
      db
        .select({
          id: adjustments.id,
          enrollmentId: adjustments.enrollmentId,
          componentId: adjustments.componentId,
          points: adjustments.points,
          visibleToStudent: adjustments.visibleToStudent,
          reason: adjustments.reason,
          date: adjustments.date,
          integrityCaseId: adjustments.integrityCaseId,
          createdAt: adjustments.createdAt,
          createdBy: adjustments.createdBy,
        })
        .from(adjustments)
        .where(eq(adjustments.courseId, courseId))
        .orderBy(adjustments.createdAt, adjustments.id),
      db
        .select({
          id: integrityCases.id,
          enrollmentId: integrityCases.enrollmentId,
          itemId: integrityCases.itemId,
          title: integrityCases.title,
          similarity: integrityCases.similarity,
          aiPercent: integrityCases.aiPercent,
          link: integrityCases.link,
          status: integrityCases.status,
          penaltyPoints: integrityCases.penaltyPoints,
          penaltyComponentId: integrityCases.penaltyComponentId,
          note: integrityCases.note,
          createdAt: integrityCases.createdAt,
          updatedAt: integrityCases.updatedAt,
        })
        .from(integrityCases)
        .where(eq(integrityCases.courseId, courseId))
        .orderBy(integrityCases.createdAt, integrityCases.id),
    ]);

  const course = courseRows[0];
  if (!course) throw new Error('Course not found');

  return {
    course: {
      id: course.id,
      code: course.code,
      title: course.title,
      section: course.section,
      semester: course.semester,
      department: course.department,
      facultyName: course.facultyName,
      archived: course.archived,
      createdAt: course.createdAt.getTime(),
      updatedAt: course.updatedAt.getTime(),
    },
    settings: parseCourseSettings(course.settings),
    students: enrollmentRows.map((row) => ({
      enrollmentId: row.enrollmentId,
      studentId: row.studentId,
      studentCode: row.studentCode,
      name: row.name,
      email: row.email,
      serial: row.serial,
      status: row.status,
      specialGrade: row.specialGrade,
      note: row.note,
      hasPassword: Number(row.hasPassword) === 1,
      lastLoginAt: row.lastLoginAt === null ? null : row.lastLoginAt.getTime(),
    })),
    components: componentRows,
    items: itemRows,
    marks: markRows,
    sessions: sessionRows,
    attendance: attendanceRows,
    adjustments: adjustmentRows.map((a) => ({
      ...a,
      date: a.date ?? todayISO(getEnv().timezone, a.createdAt.getTime()),
      createdAt: a.createdAt.getTime(),
    })),
    integrityCases: caseRows.map((c) => ({ ...c, createdAt: c.createdAt.getTime(), updatedAt: c.updatedAt.getTime() })),
  };
}

/**
 * Everything one course page needs, in one database round trip. Plain JSON, no password data.
 * Callers check access before calling. Cached per request.
 */
export const loadCourseBundle = cache(load);

export function computeBundle(
  bundle: CourseBundle,
  audience: Audience,
): { grades: CourseResults; attendance: AttendanceResult } {
  const enrollmentList = bundle.students.map((s) => ({ id: s.enrollmentId, status: s.status, specialGrade: s.specialGrade }));
  return {
    grades: computeCourseResults({
      enrollments: enrollmentList,
      components: bundle.components,
      items: bundle.items,
      marks: bundle.marks,
      adjustments: bundle.adjustments,
      grading: bundle.settings.grading,
      audience,
    }),
    attendance: computeAttendance({
      sessions: bundle.sessions,
      records: bundle.attendance,
      enrollments: bundle.students.map((s) => ({ id: s.enrollmentId, status: s.status })),
      config: bundle.settings.attendance,
    }),
  };
}
