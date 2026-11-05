import { ArrowLeft } from 'lucide-react';
import { and, eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { StudentCourseView } from '@/components/portal-view/student-course-view';
import { ButtonLink } from '@/components/ui/button-link';
import { requireStudent } from '@/lib/auth/guards';
import { getDb } from '@/lib/db';
import { enrollments } from '@/lib/db/schema';
import { todayISO } from '@/lib/dates';
import { getEnv } from '@/lib/env';
import { routes } from '@/lib/routes';
import { loadCourseBundle } from '@/server/queries/course-bundle';
import { buildStudentView } from '@/server/queries/student-view';

export const metadata = { title: 'Course' };

export default async function StudentCoursePage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const student = await requireStudent();

  const rows = await getDb()
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(and(eq(enrollments.courseId, courseId), eq(enrollments.studentId, student.id)))
    .limit(1);
  const enrollment = rows[0];
  if (!enrollment) notFound();

  const env = getEnv();
  const bundle = await loadCourseBundle(courseId);
  if (!bundle.settings.portal.visible) notFound();
  const view = buildStudentView(bundle, enrollment.id, { institutionName: env.institutionName, today: todayISO(env.timezone) });
  if (view === null) notFound();

  return (
    <div className="flex flex-col gap-4">
      <div>
        <ButtonLink href={routes.me()} variant="ghost" size="sm" className="-ml-3">
          <ArrowLeft aria-hidden="true" />
          My courses
        </ButtonLink>
      </div>
      <StudentCourseView view={view} />
    </div>
  );
}
