// Client-safe pure helpers for the dashboard and the overview. Types only from server modules.
import type { AttendanceResult } from '@/lib/attendance';
import type { CourseResults } from '@/lib/grading';
import { routes } from '@/lib/routes';
import type { CourseBundle } from '@/server/queries/course-bundle';

export type CourseStats = {
  activeStudents: number;
  withdrawnStudents: number;
  heldClasses: number;
  /** Planned classes from the settings, else the classes on the schedule that count. 0 when neither is known. */
  plannedClasses: number;
  averageAttendance: number | null;
  belowThreshold: number;
  threshold: number;
  publishedItems: number;
  totalItems: number;
  classAverage: number | null;
  invitedStudents: number;
  componentCount: number;
  weightTotal: number;
};

type StatsInput = Pick<CourseBundle, 'students' | 'components' | 'items' | 'sessions' | 'settings'>;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Everything the cards and tiles show, from data the caller already computed. */
export function computeCourseStats(
  bundle: StatsInput,
  attendance: Pick<AttendanceResult, 'students' | 'heldSessionIds' | 'averagePercent'>,
  grades: Pick<CourseResults, 'totalStats'>,
): CourseStats {
  const active = bundle.students.filter((s) => s.status === 'active');
  const scheduled = bundle.sessions.filter((s) => s.counts).length;
  const planned = bundle.settings.attendance.plannedClasses;
  return {
    activeStudents: active.length,
    withdrawnStudents: bundle.students.length - active.length,
    heldClasses: attendance.heldSessionIds.length,
    plannedClasses: planned !== null && planned > 0 ? planned : scheduled,
    averageAttendance: attendance.averagePercent,
    belowThreshold: active.filter((s) => attendance.students[s.enrollmentId]?.belowThreshold === true).length,
    threshold: bundle.settings.attendance.threshold,
    publishedItems: bundle.items.filter((i) => i.published).length,
    totalItems: bundle.items.length,
    classAverage: grades.totalStats.count > 0 ? grades.totalStats.avg : null,
    invitedStudents: active.filter((s) => s.hasPassword).length,
    componentCount: bundle.components.length,
    weightTotal: round2(bundle.components.reduce((sum, c) => sum + c.weight, 0)),
  };
}

export type ChecklistStep = {
  key: 'roster' | 'assessments' | 'portal';
  label: string;
  detail: string;
  done: boolean;
  href: string;
  action: string;
};

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** The three setup steps for a new course, in order. */
export function buildChecklist(stats: CourseStats, courseId: string): ChecklistStep[] {
  const weightsOk = stats.componentCount > 0 && Math.abs(stats.weightTotal - 100) < 0.005;
  return [
    {
      key: 'roster',
      label: 'Add your students',
      detail:
        stats.activeStudents > 0
          ? `${plural(stats.activeStudents, 'active student', 'active students')} on the roster.`
          : 'Paste the class list from your sheet or upload a CSV.',
      done: stats.activeStudents > 0,
      href: routes.studentsImport(courseId),
      action: 'Add students',
    },
    {
      key: 'assessments',
      label: 'Set up assessments',
      detail: weightsOk
        ? 'Weights add up to 100.'
        : stats.componentCount === 0
          ? 'No components yet. Weights must add up to 100.'
          : `Weights add up to ${stats.weightTotal} of 100.`,
      done: weightsOk,
      href: routes.assessments(courseId),
      action: 'Open assessments',
    },
    {
      key: 'portal',
      label: 'Invite students to the portal',
      detail:
        stats.activeStudents === 0
          ? 'Add students first.'
          : `${stats.invitedStudents} of ${stats.activeStudents} have a password.`,
      done: stats.activeStudents > 0 && stats.invitedStudents >= stats.activeStudents,
      href: routes.portal(courseId),
      action: 'Open portal',
    },
  ];
}

export function isSetupComplete(steps: readonly ChecklistStep[]): boolean {
  return steps.every((step) => step.done);
}

/** 'Last backup: 3 days ago' text parts. `now` is injected so tests do not depend on the clock. */
export function backupAge(lastBackupAt: number | null, now: number): string {
  if (lastBackupAt === null) return 'No backup yet';
  const days = Math.max(0, Math.floor((now - lastBackupAt) / 86_400_000));
  if (days === 0) return 'Last backup: today';
  if (days === 1) return 'Last backup: 1 day ago';
  return `Last backup: ${days} days ago`;
}

/** Current season and year from a YYYY-MM-DD date: Jan to Apr Spring, May to Aug Summer, else Fall. */
export function currentSemesterParts(todayIso: string): { season: 'Spring' | 'Summer' | 'Fall'; year: string } {
  const year = todayIso.slice(0, 4);
  const month = Number(todayIso.slice(5, 7));
  const season = month >= 1 && month <= 4 ? 'Spring' : month >= 5 && month <= 8 ? 'Summer' : 'Fall';
  return { season, year };
}
