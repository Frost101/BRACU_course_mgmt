import { Archive } from 'lucide-react';
import type { ReactNode } from 'react';
import { CourseHeader } from '@/components/shell/course-header';
import { courseTabsFor } from '@/components/shell/nav-config';
import { LinkTabs } from '@/components/ui/link-tabs';
import { requireCourseAccess } from '@/lib/auth/guards';

// UX only: layouts do not re-run on client navigation, so every page below checks access itself.
export default async function CourseLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const { course, caps, readOnly } = await requireCourseAccess(courseId, 'view');
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <CourseHeader
          code={course.code}
          title={course.title}
          section={course.section}
          semester={course.semester}
          department={course.department}
          archived={course.archived}
        />
        <LinkTabs items={courseTabsFor(courseId, caps)} aria-label="Course sections" />
      </div>
      {readOnly ? (
        <div role="status" className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
          <Archive aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <p className="font-medium">This course is archived. Unarchive it in Settings to make changes.</p>
        </div>
      ) : null}
      <div>{children}</div>
    </div>
  );
}
