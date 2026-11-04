import Link from 'next/link';
import { ProgressBar } from '@/components/ui/progress-bar';
import { buttonClasses } from '@/components/ui/button-styles';
import { fmt, fmtPercent } from '@/lib/format';
import { routes } from '@/lib/routes';
import type { DashboardCourse } from '@/server/queries/dashboard';

function Figure({ label, value, of }: { label: string; value: string; of?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-fg-muted">{label}</dt>
      <dd className="tnum mt-0.5 text-lg leading-6 font-semibold text-fg">
        {value}
        {of ? <span className="text-sm font-normal text-fg-muted"> of {of}</span> : null}
      </dd>
    </div>
  );
}

/** One course on the dashboard. The title link covers the card; the action links sit above it. */
export function CourseCard({ course }: { course: DashboardCourse }) {
  const { stats } = course;
  const attendance = stats.averageAttendance;
  const hasActions = course.canAttendance || course.canMarks;
  return (
    <article className="group relative flex flex-col rounded-xl border border-line bg-surface p-4 shadow-sm transition-[border-color,box-shadow] duration-150 ease-out focus-within:border-line-strong hover:border-line-strong hover:shadow-md sm:p-5">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className="rounded-md bg-primary-soft px-2 py-0.5 font-mono text-sm font-semibold tracking-tight text-primary-ink">
          {course.code}
        </span>
        <span className="text-sm font-medium text-fg-muted">Section {course.section}</span>
      </div>
      <h2 className="mt-3 text-base leading-6 font-semibold text-fg">
        <Link
          href={routes.course(course.id)}
          className="rounded-sm after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
        >
          {course.title}
        </Link>
      </h2>
      <p className="mt-0.5 text-sm text-fg-muted">{course.semester}</p>

      <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-line pt-4">
        <Figure label="Students" value={fmt(stats.activeStudents, 0)} />
        <Figure
          label="Classes held"
          value={fmt(stats.heldClasses, 0)}
          of={stats.plannedClasses > 0 ? fmt(stats.plannedClasses, 0) : undefined}
        />
        <Figure label="Published" value={fmt(stats.publishedItems, 0)} of={fmt(stats.totalItems, 0)} />
      </dl>

      <div className="mt-4">
        <div className="flex items-baseline justify-between gap-3 text-xs font-medium text-fg-muted">
          <span>Average attendance</span>
          <span className="tnum text-sm font-semibold text-fg">{attendance === null ? '-' : fmtPercent(attendance)}</span>
        </div>
        <ProgressBar
          className="mt-1.5"
          label={`Average attendance for ${course.code}`}
          value={attendance ?? 0}
          tone={attendance === null ? 'neutral' : attendance >= 75 ? 'accent' : attendance >= 60 ? 'warning' : 'danger'}
        />
      </div>

      {hasActions ? (
        <div className="relative z-10 mt-5 flex flex-wrap gap-2">
          {course.canAttendance ? (
            <Link href={routes.attendanceTake(course.id)} className={buttonClasses('primary', 'sm')}>
              Take attendance
            </Link>
          ) : null}
          {course.canMarks ? (
            <Link href={routes.marks(course.id)} className={buttonClasses('secondary', 'sm')}>
              Marks
            </Link>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
