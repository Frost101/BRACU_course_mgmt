import { ArrowLeft } from 'lucide-react';
import { ImportForm } from '@/components/roster/import-form';
import { ButtonLink } from '@/components/ui/button-link';
import { PageHeader } from '@/components/ui/page-header';
import { requireCourseAccess } from '@/lib/auth/guards';
import { routes } from '@/lib/routes';
import { loadCourseBundle } from '@/server/queries/course-bundle';

export const metadata = { title: 'Import students' };

export default async function ImportStudentsPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const access = await requireCourseAccess(courseId, 'manage');
  const bundle = await loadCourseBundle(courseId);

  const statuses = access.settings.attendance.statuses.map((status) => ({ key: status.key, label: status.label }));
  const heldCount = new Set(bundle.attendance.map((record) => record.sessionId)).size;
  const defaultStatusKey = statuses.find((status) => status.key === 'S')?.key ?? null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Import students"
        description="Add a whole class list at once. Students already in the system are matched by ID."
        actions={
          <ButtonLink href={routes.students(courseId)} variant="ghost" className="-ml-4 sm:ml-0">
            <ArrowLeft aria-hidden="true" />
            Back to students
          </ButtonLink>
        }
      />
      {access.readOnly ? (
        <p className="text-sm text-fg-muted">This course is archived, so students cannot be imported.</p>
      ) : (
        <ImportForm courseId={courseId} statuses={statuses} heldCount={heldCount} defaultStatusKey={defaultStatusKey} />
      )}
    </div>
  );
}
