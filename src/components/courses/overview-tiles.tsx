import Link from 'next/link';
import type { ReactNode } from 'react';
import { Stat, type StatTone } from '@/components/ui/stat';
import { fmt, fmtPercent } from '@/lib/format';
import { routes } from '@/lib/routes';
import type { CourseStats } from './course-stats';

function Of({ main, total }: { main: string; total: string }) {
  return (
    <>
      {main}
      <span className="ml-1.5 text-base font-medium text-fg-muted">of {total}</span>
    </>
  );
}

function Tile({ href, children }: { href?: string; children: ReactNode }) {
  if (href === undefined) return children;
  return (
    <Link href={href} className="block rounded-xl transition-shadow duration-150 ease-out hover:shadow-md [&>div]:h-full [&>div]:hover:border-line-strong">
      {children}
    </Link>
  );
}

export type OverviewTilesProps = {
  courseId: string;
  stats: CourseStats;
  canAttendance: boolean;
  /** Manage only. Assistants never get grade figures. */
  showGrades: boolean;
};

export function OverviewTiles({ courseId, stats, canAttendance, showGrades }: OverviewTilesProps) {
  const belowTone: StatTone = stats.belowThreshold > 0 ? 'warning' : 'accent';
  return (
    <div className={`grid grid-cols-2 gap-3 sm:gap-4 ${showGrades ? 'lg:grid-cols-3' : 'lg:grid-cols-4'}`}>
      <Tile href={routes.students(courseId)}>
        <Stat
          label="Active students"
          value={fmt(stats.activeStudents, 0)}
          hint={stats.withdrawnStudents > 0 ? `${stats.withdrawnStudents} withdrawn` : 'On the roster'}
        />
      </Tile>
      <Stat
        label="Classes held"
        value={stats.plannedClasses > 0 ? <Of main={fmt(stats.heldClasses, 0)} total={fmt(stats.plannedClasses, 0)} /> : fmt(stats.heldClasses, 0)}
        hint={stats.plannedClasses > 0 ? 'Out of planned classes' : 'No classes planned yet'}
      />
      <Stat
        label="Average attendance"
        value={stats.averageAttendance === null ? '-' : fmtPercent(stats.averageAttendance)}
        hint={stats.averageAttendance === null ? 'No classes held yet' : 'Across active students'}
        tone="primary"
      />
      <Tile href={canAttendance ? routes.attendanceGrid(courseId) : undefined}>
        <Stat
          label="Below threshold"
          value={fmt(stats.belowThreshold, 0)}
          hint={`Under ${fmt(stats.threshold, 1)}% attendance`}
          tone={stats.heldClasses === 0 ? 'neutral' : belowTone}
        />
      </Tile>
      <Stat
        label="Items published"
        value={<Of main={fmt(stats.publishedItems, 0)} total={fmt(stats.totalItems, 0)} />}
        hint="Visible to students"
      />
      {showGrades ? (
        <Stat
          label="Class average"
          value={stats.classAverage === null ? '-' : fmt(stats.classAverage, 2)}
          hint={stats.classAverage === null ? 'No marks yet' : 'Total out of 100'}
          tone="accent"
        />
      ) : null}
    </div>
  );
}
