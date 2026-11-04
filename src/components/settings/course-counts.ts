import 'server-only';
import { eq, inArray, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { attendance, classSessions, enrollments, items, marks } from '@/lib/db/schema';

export type CourseDataCounts = { students: number; marks: number; attendance: number; sessions: number };

function countOf(rows: Array<{ n: number }>): number {
  return Number(rows[0]?.n ?? 0);
}

/** Row counts shown in the delete confirmation and written to the audit row. Every query is scoped to the course. */
export async function courseDataCounts(courseId: string): Promise<CourseDataCounts> {
  const db = getDb();
  const itemIds = db.select({ id: items.id }).from(items).where(eq(items.courseId, courseId));
  const sessionIds = db.select({ id: classSessions.id }).from(classSessions).where(eq(classSessions.courseId, courseId));
  const [studentRows, markRows, attendanceRows, sessionRows] = await Promise.all([
    db.select({ n: sql<number>`count(*)` }).from(enrollments).where(eq(enrollments.courseId, courseId)),
    db.select({ n: sql<number>`count(*)` }).from(marks).where(inArray(marks.itemId, itemIds)),
    db.select({ n: sql<number>`count(*)` }).from(attendance).where(inArray(attendance.sessionId, sessionIds)),
    db.select({ n: sql<number>`count(*)` }).from(classSessions).where(eq(classSessions.courseId, courseId)),
  ]);
  return {
    students: countOf(studentRows),
    marks: countOf(markRows),
    attendance: countOf(attendanceRows),
    sessions: countOf(sessionRows),
  };
}

/** Attendance records per status key in one course. */
export async function attendanceStatusUsage(courseId: string): Promise<Record<string, number>> {
  const db = getDb();
  const rows = await db
    .select({ key: attendance.statusKey, n: sql<number>`count(*)` })
    .from(attendance)
    .where(inArray(attendance.sessionId, db.select({ id: classSessions.id }).from(classSessions).where(eq(classSessions.courseId, courseId))))
    .groupBy(attendance.statusKey);
  const usage: Record<string, number> = {};
  for (const row of rows) usage[row.key] = Number(row.n);
  return usage;
}
