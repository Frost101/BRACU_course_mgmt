import { and, eq, inArray } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import type { Db } from './index';
import {
  adjustments,
  attendance,
  authSessions,
  classSessions,
  components,
  courseStaff,
  courses,
  emailLog,
  enrollments,
  integrityCases,
  items,
  marks,
  passwordResets,
  students,
} from './schema';

// Every function returns statements in children-first order for one db.batch (see runBatch).
// Nothing relies on ON DELETE CASCADE because Turso over HTTP does not enforce foreign keys.

type Stmt = BatchItem<'sqlite'>;

function itemIdsOfCourse(db: Db, courseId: string) {
  return db.select({ id: items.id }).from(items).where(eq(items.courseId, courseId));
}

function itemIdsOfComponent(db: Db, courseId: string, componentId: string) {
  return db
    .select({ id: items.id })
    .from(items)
    .where(and(eq(items.courseId, courseId), eq(items.componentId, componentId)));
}

function sessionIdsOfCourse(db: Db, courseId: string) {
  return db.select({ id: classSessions.id }).from(classSessions).where(eq(classSessions.courseId, courseId));
}

function enrollmentIdsOfStudent(db: Db, studentId: string) {
  return db.select({ id: enrollments.id }).from(enrollments).where(eq(enrollments.studentId, studentId));
}

export function deleteItemStmts(db: Db, courseId: string, itemId: string): Stmt[] {
  const scoped = db
    .select({ id: items.id })
    .from(items)
    .where(and(eq(items.courseId, courseId), eq(items.id, itemId)));
  return [
    db.delete(marks).where(inArray(marks.itemId, scoped)),
    db
      .update(integrityCases)
      .set({ itemId: null })
      .where(and(eq(integrityCases.courseId, courseId), eq(integrityCases.itemId, itemId))),
    db.delete(items).where(and(eq(items.courseId, courseId), eq(items.id, itemId))),
  ];
}

export function deleteComponentStmts(db: Db, courseId: string, componentId: string): Stmt[] {
  const itemIds = itemIdsOfComponent(db, courseId, componentId);
  return [
    db.delete(marks).where(inArray(marks.itemId, itemIds)),
    db
      .update(integrityCases)
      .set({ itemId: null })
      .where(and(eq(integrityCases.courseId, courseId), inArray(integrityCases.itemId, itemIds))),
    db.delete(items).where(and(eq(items.courseId, courseId), eq(items.componentId, componentId))),
    // Adjustments that targeted the component now apply to the course total.
    db
      .update(adjustments)
      .set({ componentId: null })
      .where(and(eq(adjustments.courseId, courseId), eq(adjustments.componentId, componentId))),
    db
      .update(integrityCases)
      .set({ penaltyComponentId: null })
      .where(and(eq(integrityCases.courseId, courseId), eq(integrityCases.penaltyComponentId, componentId))),
    db.delete(components).where(and(eq(components.courseId, courseId), eq(components.id, componentId))),
  ];
}

export function deleteIntegrityCaseStmts(db: Db, courseId: string, caseId: string): Stmt[] {
  return [
    db.delete(adjustments).where(and(eq(adjustments.courseId, courseId), eq(adjustments.integrityCaseId, caseId))),
    db.delete(integrityCases).where(and(eq(integrityCases.courseId, courseId), eq(integrityCases.id, caseId))),
  ];
}

export function deleteSessionStmts(db: Db, courseId: string, sessionId: string): Stmt[] {
  const scoped = db
    .select({ id: classSessions.id })
    .from(classSessions)
    .where(and(eq(classSessions.courseId, courseId), eq(classSessions.id, sessionId)));
  return [
    db.delete(attendance).where(inArray(attendance.sessionId, scoped)),
    db.delete(classSessions).where(and(eq(classSessions.courseId, courseId), eq(classSessions.id, sessionId))),
  ];
}

export function deleteEnrollmentStmts(db: Db, courseId: string, enrollmentId: string): Stmt[] {
  const scoped = db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(and(eq(enrollments.courseId, courseId), eq(enrollments.id, enrollmentId)));
  return [
    db.delete(marks).where(inArray(marks.enrollmentId, scoped)),
    db.delete(attendance).where(inArray(attendance.enrollmentId, scoped)),
    // Adjustments of the integrity cases belong to the same enrollment, so this covers them.
    db.delete(adjustments).where(and(eq(adjustments.courseId, courseId), eq(adjustments.enrollmentId, enrollmentId))),
    db.delete(integrityCases).where(and(eq(integrityCases.courseId, courseId), eq(integrityCases.enrollmentId, enrollmentId))),
    db.delete(enrollments).where(and(eq(enrollments.courseId, courseId), eq(enrollments.id, enrollmentId))),
  ];
}

/** Audit and email log rows stay: they have no foreign key to the course. */
export function deleteCourseStmts(db: Db, courseId: string): Stmt[] {
  return [
    db.delete(marks).where(inArray(marks.itemId, itemIdsOfCourse(db, courseId))),
    db.delete(attendance).where(inArray(attendance.sessionId, sessionIdsOfCourse(db, courseId))),
    db.delete(adjustments).where(eq(adjustments.courseId, courseId)),
    db.delete(integrityCases).where(eq(integrityCases.courseId, courseId)),
    db.delete(items).where(eq(items.courseId, courseId)),
    db.delete(components).where(eq(components.courseId, courseId)),
    db.delete(classSessions).where(eq(classSessions.courseId, courseId)),
    db.delete(enrollments).where(eq(enrollments.courseId, courseId)),
    db.delete(courseStaff).where(eq(courseStaff.courseId, courseId)),
    db.delete(courses).where(eq(courses.id, courseId)),
  ];
}

export function deleteStudentStmts(db: Db, studentId: string): Stmt[] {
  const enrollmentIds = enrollmentIdsOfStudent(db, studentId);
  return [
    db.delete(authSessions).where(and(eq(authSessions.userType, 'student'), eq(authSessions.userId, studentId))),
    db.delete(passwordResets).where(and(eq(passwordResets.userType, 'student'), eq(passwordResets.userId, studentId))),
    db.delete(marks).where(inArray(marks.enrollmentId, enrollmentIds)),
    db.delete(attendance).where(inArray(attendance.enrollmentId, enrollmentIds)),
    db.delete(adjustments).where(inArray(adjustments.enrollmentId, enrollmentIds)),
    db.delete(integrityCases).where(inArray(integrityCases.enrollmentId, enrollmentIds)),
    db.delete(enrollments).where(eq(enrollments.studentId, studentId)),
    // The email log keeps its rows, but a foreign key to a deleted student would dangle.
    db.update(emailLog).set({ studentId: null }).where(eq(emailLog.studentId, studentId)),
    db.delete(students).where(eq(students.id, studentId)),
  ];
}
