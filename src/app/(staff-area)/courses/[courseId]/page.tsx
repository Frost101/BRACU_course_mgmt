import { ClipboardCheck, PencilLine } from 'lucide-react';
import { buildChecklist, computeCourseStats, isSetupComplete } from '@/components/courses/course-stats';
import { OverviewTiles } from '@/components/courses/overview-tiles';
import { RecentActivity } from '@/components/courses/recent-activity';
import { SetupChecklist } from '@/components/courses/setup-checklist';
import { ButtonLink } from '@/components/ui/button-link';
import { PageHeader } from '@/components/ui/page-header';
import { requireCourseAccess } from '@/lib/auth/guards';
import { formatDateTime } from '@/lib/dates';
import { getEnv } from '@/lib/env';
import { routes } from '@/lib/routes';
import { computeBundle, loadCourseBundle } from '@/server/queries/course-bundle';
import { loadRecentActivity } from '@/server/queries/dashboard';

export const metadata = { title: 'Overview' };

export default async function CourseOverviewPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const access = await requireCourseAccess(courseId, 'view');
  const { caps, readOnly } = access;
  const canManage = caps.includes('manage');
  const canAttendance = caps.includes('attendance');
  const canMarks = caps.includes('marks');

  const bundle = await loadCourseBundle(courseId);
  const { grades, attendance } = computeBundle(bundle, 'staff');
  const stats = computeCourseStats(bundle, attendance, grades);
  const steps = buildChecklist(stats, courseId);

  const timezone = getEnv().timezone;
  const activity = canManage ? await loadRecentActivity(courseId, 8) : [];

  const showTake = canAttendance && !readOnly;
  const showMarks = canMarks && !readOnly;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Overview"
        actions={
          showTake || showMarks ? (
            <>
              {showMarks ? (
                <ButtonLink variant={showTake ? 'secondary' : 'primary'} href={routes.marks(courseId)}>
                  <PencilLine aria-hidden="true" />
                  Enter marks
                </ButtonLink>
              ) : null}
              {showTake ? (
                <ButtonLink variant="primary" href={routes.attendanceTake(courseId)}>
                  <ClipboardCheck aria-hidden="true" />
                  Take attendance
                </ButtonLink>
              ) : null}
            </>
          ) : null
        }
      />

      <OverviewTiles courseId={courseId} stats={stats} canAttendance={canAttendance} showGrades={canManage} />

      {canManage && !readOnly && !isSetupComplete(steps) ? <SetupChecklist steps={steps} /> : null}

      {canManage ? (
        <RecentActivity
          rows={activity.map((row) => ({
            id: row.id,
            action: row.action,
            summary: row.summary,
            when: formatDateTime(row.createdAt, timezone),
            actorName: row.actorName,
          }))}
        />
      ) : null}
    </div>
  );
}
