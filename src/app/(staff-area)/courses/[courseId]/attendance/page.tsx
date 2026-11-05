import { SessionsView } from '@/components/attendance/sessions-view';
import type { SessionRow } from '@/components/attendance/types';
import { requireCourseAccess } from '@/lib/auth/guards';
import { todayISO } from '@/lib/dates';
import { getEnv } from '@/lib/env';
import { computeBundle, loadCourseBundle } from '@/server/queries/course-bundle';

export const metadata = { title: 'Attendance' };

export default async function AttendancePage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const access = await requireCourseAccess(courseId, 'attendance');
  const bundle = await loadCourseBundle(courseId);
  const { attendance: computed } = computeBundle(bundle, 'staff');
  const config = bundle.settings.attendance;

  const recordCounts = new Map<string, number>();
  for (const record of bundle.attendance) {
    recordCounts.set(record.sessionId, (recordCounts.get(record.sessionId) ?? 0) + 1);
  }

  const sessions: SessionRow[] = bundle.sessions.map((session) => {
    const stat = computed.sessionStats[session.id];
    const recordCount = recordCounts.get(session.id) ?? 0;
    return {
      id: session.id,
      date: session.date,
      label: session.label,
      topic: session.topic,
      counts: session.counts,
      position: session.position,
      present: stat?.present ?? 0,
      marked: stat?.marked ?? 0,
      recordCount,
      held: recordCount > 0,
    };
  });

  const active = bundle.students.filter((student) => student.status === 'active');
  const held = computed.heldSessionIds.length;
  const countedSessions = bundle.sessions.filter((session) => session.counts).length;
  const planned = Math.max(config.plannedClasses ?? countedSessions, held);
  const below =
    held === 0 ? 0 : active.filter((student) => computed.students[student.enrollmentId]?.belowThreshold === true).length;
  const remaining = (config.plannedClasses ?? 0) - bundle.sessions.length;

  return (
    <SessionsView
      courseId={courseId}
      today={todayISO(getEnv().timezone)}
      readOnly={access.readOnly}
      suggestedCount={remaining > 0 ? Math.min(remaining, 120) : 12}
      sessions={sessions}
      stats={{
        held,
        planned,
        average: held === 0 ? null : computed.averagePercent,
        below,
        threshold: config.threshold,
        activeCount: active.length,
      }}
    />
  );
}
