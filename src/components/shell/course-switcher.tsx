'use client';

import { BookOpen } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { Menu, type MenuItem } from '@/components/ui/menu';
import { routes } from '@/lib/routes';
import { courseNavLabel } from './nav-config';

export type SwitcherCourse = { id: string; code: string; section: string; semester: string; archived: boolean };

const NOT_COURSE_IDS = new Set(['new', 'import']);

function currentCourseId(pathname: string): string | null {
  const match = /^\/courses\/([^/]+)/.exec(pathname);
  const id = match?.[1];
  if (id === undefined || NOT_COURSE_IDS.has(id)) return null;
  return decodeURIComponent(id);
}

/** Top bar menu: jump between current courses. An archived course appears only while it is open. */
export function CourseSwitcher({ courses }: { courses: SwitcherCourse[] }) {
  const pathname = usePathname();
  const currentId = currentCourseId(pathname);
  const visible = courses.filter((course) => !course.archived || course.id === currentId);
  const labelCounts = new Map<string, number>();
  for (const course of visible) labelCounts.set(courseNavLabel(course), (labelCounts.get(courseNavLabel(course)) ?? 0) + 1);

  const labelOf = (course: SwitcherCourse): string => {
    const base = courseNavLabel(course);
    const unique = (labelCounts.get(base) ?? 0) > 1 ? `${base} · ${course.semester}` : base;
    return course.archived ? `${unique} (archived)` : unique;
  };

  const current = visible.find((course) => course.id === currentId);
  const items: MenuItem[] = visible.map((course) => ({ label: labelOf(course), href: routes.course(course.id) }));
  items.push({ label: 'All courses', href: routes.dashboard() });

  if (visible.length === 0) return <span className="truncate text-sm text-fg-muted">No courses yet</span>;

  return (
    <Menu
      label={current ? `Switch course, current course ${labelOf(current)}` : 'Switch course'}
      align="start"
      trigger={
        <>
          <BookOpen aria-hidden="true" className="text-fg-muted" />
          <span className="max-w-40 truncate sm:max-w-64">{current ? labelOf(current) : 'Courses'}</span>
        </>
      }
      items={items}
    />
  );
}
