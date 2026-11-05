import { ArrowLeft } from 'lucide-react';
import { ImportForm } from '@/components/attendance/import-form';
import { semesterYearOf } from '@/components/attendance/import-plan';
import { ButtonLink } from '@/components/ui/button-link';
import { PageHeader } from '@/components/ui/page-header';
import { requireCourseAccess } from '@/lib/auth/guards';
import { todayISO } from '@/lib/dates';
import { getEnv } from '@/lib/env';
import { routes } from '@/lib/routes';
import { loadCourseBundle } from '@/server/queries/course-bundle';

export const metadata = { title: 'Import attendance' };
// A large sheet is written in one batch.
export const maxDuration = 60;

export default async function ImportAttendancePage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const access = await requireCourseAccess(courseId, 'attendance');
  const bundle = await loadCourseBundle(courseId);

  const semesterYear =
    semesterYearOf(bundle.course.semester) ?? Number(todayISO(getEnv().timezone).slice(0, 4));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Import attendance"
        description="Bring in attendance you already took in a sheet. Marks are matched by student ID."
        actions={
          <ButtonLink href={routes.attendance(courseId)} variant="ghost" className="-ml-4 sm:ml-0">
            <ArrowLeft aria-hidden="true" />
            Back to classes
          </ButtonLink>
        }
      />
      {access.readOnly ? (
        <p className="text-sm text-fg-muted">This course is archived, so attendance cannot be imported.</p>
      ) : (
        <ImportForm
          courseId={courseId}
          students={bundle.students.map((student) => ({ enrollmentId: student.enrollmentId, code: student.studentCode }))}
          sessions={bundle.sessions.map((session) => ({ id: session.id, date: session.date, label: session.label }))}
          records={bundle.attendance.map((record) => ({
            sessionId: record.sessionId,
            enrollmentId: record.enrollmentId,
            statusKey: record.statusKey,
          }))}
          statuses={bundle.settings.attendance.statuses.map((status) => ({
            key: status.key,
            code: status.code,
            label: status.label,
            color: status.color,
          }))}
          semesterYear={semesterYear}
        />
      )}
    </div>
  );
}
