import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { GradeBadge } from '@/components/ui/grade-badge';
import { ProgressRing } from '@/components/ui/progress-ring';
import { fmt, fmtPercent } from '@/lib/format';
import { routes } from '@/lib/routes';
import { bandTone } from './helpers';
import type { CourseCardData } from './student-courses';

/** One course on /me. The whole card is the link. */
export function CourseCard({ course }: { course: CourseCardData }) {
  const { attendance, marks } = course;
  return (
    <Link
      href={routes.meCourse(course.courseId)}
      className="group flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 shadow-sm transition-[border-color,box-shadow] duration-150 ease-out hover:border-line-strong hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas focus-visible:outline-none sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[13px] font-semibold text-primary-ink">{course.code}</p>
          <h3 className="mt-0.5 text-base leading-6 font-semibold break-words text-fg group-hover:text-primary-ink">{course.title}</h3>
          <p className="mt-0.5 text-[13px] leading-5 text-fg-muted">
            Section {course.section} · {course.semester}
          </p>
          {course.facultyName !== '' ? <p className="mt-0.5 text-[13px] leading-5 text-fg-muted">Taught by {course.facultyName}</p> : null}
        </div>
        {course.grade !== null ? <GradeBadge letter={course.grade} /> : null}
      </div>

      {course.withdrawn ? <Badge tone="neutral">Withdrawn</Badge> : null}

      {attendance !== null || marks !== null ? (
        <div className="flex items-center gap-5 border-t border-line pt-4">
          {attendance !== null ? (
            <div className="flex items-center gap-3">
              <ProgressRing value={attendance.percent ?? 0} size={56} stroke={6} tone={attendance.tone ? bandTone(attendance.tone) : 'primary'} label="Attendance">
                <span className="text-[13px]">{attendance.percent === null ? '-' : fmtPercent(attendance.percent)}</span>
              </ProgressRing>
              <div className="text-[13px] leading-5">
                <p className="font-medium text-fg">Attendance</p>
                <p className="text-fg-muted">{attendance.percent === null ? 'No classes yet' : attendance.label}</p>
              </div>
            </div>
          ) : null}
          {marks !== null ? (
            <div className="min-w-0 text-[13px] leading-5">
              <p className="font-medium text-fg">Marks so far</p>
              {marks.possible > 0 ? (
                <p className="tnum text-fg-muted">
                  <span className="text-base font-semibold text-fg">{fmt(marks.earned)}</span> / {fmt(marks.possible)}
                </p>
              ) : (
                <p className="text-fg-muted">No marks yet</p>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </Link>
  );
}
