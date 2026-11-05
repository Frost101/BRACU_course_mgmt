import { CalendarX } from 'lucide-react';
import { GridView } from '@/components/attendance/grid-view';
import { NewClassButton } from '@/components/attendance/new-class-button';
import { ButtonLink } from '@/components/ui/button-link';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { requireCourseAccess } from '@/lib/auth/guards';
import { todayISO } from '@/lib/dates';
import { getEnv } from '@/lib/env';
import { routes } from '@/lib/routes';
import { compareStudentCodes } from '@/lib/students';
import { loadCourseBundle } from '@/server/queries/course-bundle';

export const metadata = { title: 'Attendance grid' };

export default async function AttendanceGridPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const access = await requireCourseAccess(courseId, 'attendance');
  const bundle = await loadCourseBundle(courseId);

  const sessions = bundle.sessions
    .filter((session) => session.counts)
    .map((session) => ({
      id: session.id,
      date: session.date,
      label: session.label,
      counts: session.counts,
      position: session.position,
    }));
  const sessionIds = new Set(sessions.map((s) => s.id));
  const initial: Record<string, string> = {};
  for (const record of bundle.attendance) {
    if (sessionIds.has(record.sessionId)) initial[`${record.sessionId}:${record.enrollmentId}`] = record.statusKey;
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Attendance grid"
        description="Every student and every counted class on one sheet."
        actions={
          <>
            {access.readOnly ? null : (
              <NewClassButton
                courseId={courseId}
                today={todayISO(getEnv().timezone)}
                sessions={bundle.sessions.map((s) => ({ id: s.id, date: s.date, label: s.label, position: s.position }))}
              />
            )}
            <ButtonLink variant="secondary" href={routes.attendance(courseId)}>
              Back to classes
            </ButtonLink>
          </>
        }
      />
      {sessions.length === 0 ? (
        <EmptyState
          icon={<CalendarX />}
          title="No classes yet"
          description="Add classes first, then mark them here or on the take page."
          action={
            <ButtonLink variant="primary" href={routes.attendance(courseId)}>
              Go to classes
            </ButtonLink>
          }
        />
      ) : (
        <GridView
          courseId={courseId}
          students={bundle.students
            .map((s) => ({
              enrollmentId: s.enrollmentId,
              code: s.studentCode,
              name: s.name,
              withdrawn: s.status === 'withdrawn',
            }))
            .sort((a, b) => compareStudentCodes(a.code, b.code))}
          sessions={sessions}
          initial={initial}
          config={bundle.settings.attendance}
          readOnly={access.readOnly}
        />
      )}
    </div>
  );
}
