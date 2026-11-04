import 'server-only';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/lib/db';
import { attendance, classSessions, courses } from '@/lib/db/schema';
import { fail, ok, type ActionResult } from '@/lib/result';
import { attendanceSettingsSchema, gradingSettingsSchema, portalSettingsSchema } from '@/lib/settings/course-settings';

export type SettingsSection = 'attendance' | 'grading' | 'portal';

const SECTION_SCHEMAS: Record<SettingsSection, z.ZodType<unknown>> = {
  attendance: attendanceSettingsSchema,
  grading: gradingSettingsSchema,
  portal: portalSettingsSchema,
};

function describeIssues(error: z.ZodError): { message: string; fieldErrors: Record<string, string> } {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const path = issue.path.join('.');
    if (!(path in fieldErrors)) fieldErrors[path] = issue.message;
  }
  const first = error.issues[0];
  const where = first && first.path.length > 0 ? `${first.path.join('.')}: ` : '';
  return { message: first ? `${where}${first.message}` : 'Invalid settings.', fieldErrors };
}

/**
 * Validates one settings section and writes only that section, so a save of one section never
 * overwrites another. Returns a failed ActionResult (never throws) for invalid input or a missing course.
 * The parsed value is stored, so schema transforms (sorted bands and scale) apply.
 */
export async function saveCourseSettingsSection(
  courseId: string,
  section: SettingsSection,
  value: unknown,
): Promise<ActionResult<null>> {
  const parsed = SECTION_SCHEMAS[section].safeParse(value);
  if (!parsed.success) {
    const { message, fieldErrors } = describeIssues(parsed.error);
    return fail(message, fieldErrors);
  }
  const db = getDb();
  const result = await db
    .update(courses)
    .set({
      settings: sql`json_set(${courses.settings}, ${`$.${section}`}, json(${JSON.stringify(parsed.data)}))`,
      updatedAt: new Date(),
    })
    .where(eq(courses.id, courseId));
  if (result.rowsAffected === 0) return fail('Course not found.');
  return ok();
}

/** Moves every record of one status key to another within one course. Returns the rows changed. */
export async function remapAttendanceStatus(courseId: string, fromKey: string, toKey: string): Promise<number> {
  if (fromKey === toKey) return 0;
  const db = getDb();
  const result = await db
    .update(attendance)
    .set({ statusKey: toKey, updatedAt: new Date() })
    .where(
      and(
        eq(attendance.statusKey, fromKey),
        inArray(
          attendance.sessionId,
          db.select({ id: classSessions.id }).from(classSessions).where(eq(classSessions.courseId, courseId)),
        ),
      ),
    );
  return result.rowsAffected;
}
