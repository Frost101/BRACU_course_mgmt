import 'server-only';
import { desc, eq } from 'drizzle-orm';
import { backupAge, computeCourseStats, type CourseStats } from '@/components/courses/course-stats';
import { listAccessibleCourses } from '@/lib/auth/guards';
import type { SafeStaff } from '@/lib/auth/types';
import { getDb } from '@/lib/db';
import { appSettings, auditLog, staff as staffTable } from '@/lib/db/schema';
import { computeBundle, loadCourseBundle } from '@/server/queries/course-bundle';

export type DashboardCourse = {
  id: string;
  code: string;
  section: string;
  title: string;
  semester: string;
  canAttendance: boolean;
  canMarks: boolean;
  stats: Pick<
    CourseStats,
    'activeStudents' | 'heldClasses' | 'plannedClasses' | 'averageAttendance' | 'publishedItems' | 'totalItems'
  >;
};

export type PastCourse = { id: string; code: string; section: string; title: string; semester: string };

export type DashboardData = {
  current: DashboardCourse[];
  past: PastCourse[];
  /** Owner only: 'Last backup: 3 days ago' or 'No backup yet'. Null for assistants. */
  backupText: string | null;
  hasBackup: boolean;
};

async function readLastBackupAt(): Promise<number | null> {
  const rows = await getDb().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, 'last_backup_at')).limit(1);
  const value = rows[0]?.value;
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

/** Cards for current courses (computed from each course bundle) and a plain list of archived ones. */
export async function loadDashboard(staff: SafeStaff): Promise<DashboardData> {
  const accessible = await listAccessibleCourses(staff);
  const currentRows = accessible.filter((course) => !course.archived);
  const pastRows = accessible.filter((course) => course.archived);

  const [current, lastBackupAt] = await Promise.all([
    Promise.all(
      currentRows.map(async (course): Promise<DashboardCourse> => {
        const bundle = await loadCourseBundle(course.id);
        const { grades, attendance } = computeBundle(bundle, 'staff');
        const stats = computeCourseStats(bundle, attendance, grades);
        return {
          id: course.id,
          code: course.code,
          section: course.section,
          title: course.title,
          semester: course.semester,
          canAttendance: course.caps.includes('attendance'),
          canMarks: course.caps.includes('marks'),
          stats: {
            activeStudents: stats.activeStudents,
            heldClasses: stats.heldClasses,
            plannedClasses: stats.plannedClasses,
            averageAttendance: stats.averageAttendance,
            publishedItems: stats.publishedItems,
            totalItems: stats.totalItems,
          },
        };
      }),
    ),
    staff.role === 'owner' ? readLastBackupAt() : Promise.resolve(null),
  ]);

  return {
    current,
    past: pastRows.map(({ id, code, section, title, semester }) => ({ id, code, section, title, semester })),
    backupText: staff.role === 'owner' ? backupAge(lastBackupAt, Date.now()) : null,
    hasBackup: lastBackupAt !== null,
  };
}

export type ActivityEntry = { id: string; action: string; summary: string; createdAt: number; actorName: string | null };

/** Latest audit rows of one course. Callers check the manage capability first. */
export async function loadRecentActivity(courseId: string, limit: number): Promise<ActivityEntry[]> {
  const rows = await getDb()
    .select({
      id: auditLog.id,
      action: auditLog.action,
      summary: auditLog.summary,
      createdAt: auditLog.createdAt,
      actorType: auditLog.actorType,
      actorName: staffTable.name,
    })
    .from(auditLog)
    .leftJoin(staffTable, eq(staffTable.id, auditLog.actorId))
    .where(eq(auditLog.courseId, courseId))
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(limit);
  return rows.map((row) => ({
    id: row.id,
    action: row.action,
    summary: row.summary,
    createdAt: row.createdAt.getTime(),
    actorName: row.actorType === 'staff' ? row.actorName : null,
  }));
}
