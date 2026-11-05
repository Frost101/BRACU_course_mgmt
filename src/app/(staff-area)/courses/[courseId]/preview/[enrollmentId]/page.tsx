import { ArrowLeft } from 'lucide-react';
import { notFound } from 'next/navigation';
import { FormAlert } from '@/components/auth/form-alert';
import { StudentCourseView } from '@/components/portal-view/student-course-view';
import { ButtonLink } from '@/components/ui/button-link';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { requireCourseAccess } from '@/lib/auth/guards';
import { todayISO } from '@/lib/dates';
import { getEnv } from '@/lib/env';
import { routes } from '@/lib/routes';
import { loadCourseBundle } from '@/server/queries/course-bundle';
import { buildStudentView } from '@/server/queries/student-view';

export const metadata = { title: 'Student preview' };

export default async function StudentPreviewPage({
  params,
}: {
  params: Promise<{ courseId: string; enrollmentId: string }>;
}) {
  const { courseId, enrollmentId } = await params;
  await requireCourseAccess(courseId, 'manage');

  // The bundle only holds this course's enrollments, so an id from another course is not found.
  const env = getEnv();
  const bundle = await loadCourseBundle(courseId);
  const view = buildStudentView(bundle, enrollmentId, { institutionName: env.institutionName, today: todayISO(env.timezone) });
  if (view === null) notFound();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <ButtonLink href={routes.student(courseId, enrollmentId)} variant="ghost" size="sm" className="-ml-3">
          <ArrowLeft aria-hidden="true" />
          Back to {view.student.name}
        </ButtonLink>
      </div>
      <PageHeader title="Student preview" description="Nothing here can be changed." />
      <Card className="bg-canvas-subtle">
        <div className="flex flex-col gap-5">
          <FormAlert tone="info">Preview: this is what {view.student.name} sees.</FormAlert>
          {bundle.settings.portal.visible ? null : (
            <FormAlert tone="warning">The portal is switched off for this course, so students cannot open this page.</FormAlert>
          )}
          <StudentCourseView view={view} headingAs="h2" />
        </div>
      </Card>
    </div>
  );
}
