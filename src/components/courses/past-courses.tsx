import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { routes } from '@/lib/routes';
import type { PastCourse } from '@/server/queries/dashboard';

/** Archived courses in a collapsed list. Native details keeps it working without client code. */
export function PastCourses({ courses }: { courses: PastCourse[] }) {
  if (courses.length === 0) return null;
  return (
    <details className="group rounded-xl border border-line bg-surface shadow-sm">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-fg select-none marker:content-none hover:bg-surface-2 sm:px-5 [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden="true" className="size-4 text-fg-muted transition-transform duration-150 ease-out group-open:rotate-90" />
        Past courses
        <Badge>{courses.length}</Badge>
      </summary>
      <ul className="divide-y divide-line border-t border-line">
        {courses.map((course) => (
          <li key={course.id}>
            <Link
              href={routes.course(course.id)}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm hover:bg-surface-2 sm:px-5"
            >
              <span className="rounded-md bg-surface-2 px-2 py-0.5 font-mono text-[13px] font-semibold text-fg">{course.code}</span>
              <span className="min-w-0 flex-1 basis-48 truncate font-medium text-fg">{course.title}</span>
              <span className="text-fg-muted">
                Section {course.section} · {course.semester}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
