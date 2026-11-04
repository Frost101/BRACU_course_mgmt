import { Download, Upload } from 'lucide-react';
import { AddStudentButton } from '@/components/roster/student-dialogs';
import { RosterTable } from '@/components/roster/roster-table';
import { buttonClasses } from '@/components/ui/button-styles';
import { ButtonLink } from '@/components/ui/button-link';
import { PageHeader } from '@/components/ui/page-header';
import { requireCourseAccess } from '@/lib/auth/guards';
import { appLink, isEmailConfigured } from '@/lib/email/mailer';
import { getEnv } from '@/lib/env';
import { courseFileStem } from '@/lib/http';
import { routes } from '@/lib/routes';
import { loadCourseBundle } from '@/server/queries/course-bundle';
import { buildRosterRows } from '@/server/queries/roster';

// Password resets from this page may send email.
export const maxDuration = 60;

export const metadata = { title: 'Students' };

export default async function StudentsPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const access = await requireCourseAccess(courseId, 'view');
  const canManage = access.caps.includes('manage');
  const canEdit = canManage && !access.readOnly;

  const bundle = await loadCourseBundle(courseId);
  const rows = buildRosterRows(bundle, { canManage, timezone: getEnv().timezone });
  const active = rows.filter((row) => row.status === 'active').length;
  const withdrawn = rows.length - active;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Students"
        description={`${active} active, ${withdrawn} withdrawn.`}
        actions={
          canManage ? (
            <>
              {canEdit ? <AddStudentButton courseId={courseId} /> : null}
              {canEdit ? (
                <ButtonLink href={routes.studentsImport(courseId)}>
                  <Upload aria-hidden="true" />
                  Import
                </ButtonLink>
              ) : null}
              <a href={routes.apiStudentsExport(courseId)} download className={buttonClasses('secondary', 'md')}>
                <Download aria-hidden="true" />
                Export CSV
              </a>
            </>
          ) : null
        }
      />
      <RosterTable
        courseId={courseId}
        rows={rows}
        canManage={canManage}
        canEdit={canEdit}
        emailReady={isEmailConfigured() && appLink(routes.home()) !== null}
        fileStem={courseFileStem(access.course)}
      />
    </div>
  );
}
