import { CalendarCheck, CalendarX } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { OpenClassForm } from '@/components/attendance/open-class-form';
import { TakeView } from '@/components/attendance/take-view';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { requireCourseAccess } from '@/lib/auth/guards';
import { formatDateLong, formatDateShort, isISODate, todayISO } from '@/lib/dates';
import { getEnv } from '@/lib/env';
import { routes } from '@/lib/routes';
import { compareStudentCodes } from '@/lib/students';
import { loadCourseBundle } from '@/server/queries/course-bundle';

export const metadata = { title: 'Take attendance' };

export default async function TakeAttendancePage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { courseId } = await params;
  const access = await requireCourseAccess(courseId, 'attendance');
  const query = await searchParams;
  const bundle = await loadCourseBundle(courseId);
  const sessionParam = typeof query.session === 'string' && query.session !== '' ? query.session : undefined;
  const today = todayISO(getEnv().timezone);
  // The class chooser links here with ?date= when several classes share a day.
  const day = typeof query.date === 'string' && isISODate(query.date) ? query.date : today;

  let current = sessionParam === undefined ? undefined : bundle.sessions.find((s) => s.id === sessionParam);
  if (sessionParam !== undefined && !current) notFound();

  if (!current) {
    const todays = bundle.sessions.filter((s) => s.date === day);
    if (todays.length === 1) current = todays[0];
    else if (todays.length > 1) {
      return (
        <div className="flex flex-col gap-6">
          <PageHeader title="Take attendance" description={`${formatDateLong(day)}. There is more than one class ${day === today ? 'today' : 'on this day'}.`} />
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
            {todays.map((s) => (
              <li key={s.id}>
                <Link
                  href={routes.attendanceTake(courseId, s.id)}
                  className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 transition-colors duration-100 hover:bg-canvas-subtle"
                >
                  <span className="min-w-0">
                    <span className="block font-medium text-fg">{s.label}</span>
                    {s.topic ? <span className="block truncate text-[13px] text-fg-muted">{s.topic}</span> : null}
                  </span>
                  <span className="text-sm font-medium text-primary-ink">Open</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      );
    } else {
      const recent = bundle.sessions
        .filter((s) => s.date <= day)
        .slice(-4)
        .reverse();
      const upcoming = bundle.sessions.find((s) => s.date > day);
      const others = [...(upcoming ? [upcoming] : []), ...recent];
      const isToday = day === today;
      return (
        <div className="flex flex-col gap-6">
          <PageHeader title="Take attendance" />
          <EmptyState
            icon={<CalendarX />}
            title={isToday ? 'No class today' : 'No class on this day'}
            description={`${formatDateLong(day)}. ${access.readOnly ? 'This course is archived.' : 'Pick a date to open or start a class, or open another one below.'}`}
            action={
              access.readOnly ? undefined : (
                <OpenClassForm
                  key={day}
                  courseId={courseId}
                  defaultDate={day}
                  sessions={bundle.sessions.map((s) => ({ id: s.id, date: s.date, label: s.label, position: s.position }))}
                />
              )
            }
          />
          {others.length > 0 ? (
            <section aria-labelledby="other-classes" className="flex flex-col gap-2">
              <h2 id="other-classes" className="text-base font-semibold text-fg">
                Other classes
              </h2>
              <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
                {others.map((s) => (
                  <li key={s.id}>
                    <Link
                      href={routes.attendanceTake(courseId, s.id)}
                      className="flex min-h-12 items-center justify-between gap-3 px-4 py-2.5 transition-colors duration-100 hover:bg-canvas-subtle"
                    >
                      <span className="font-medium text-fg">{s.label}</span>
                      <span className="tnum text-sm text-fg-muted">{formatDateShort(s.date)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      );
    }
  }

  if (!current) notFound();
  const session = current;
  const index = bundle.sessions.findIndex((s) => s.id === session.id);
  const prev = index > 0 ? bundle.sessions[index - 1] : undefined;
  const next = bundle.sessions[index + 1];

  const active = bundle.students.filter((s) => s.status === 'active');
  const activeIds = new Set(active.map((s) => s.enrollmentId));
  const initial: Record<string, string> = {};
  for (const record of bundle.attendance) {
    if (record.sessionId === session.id && activeIds.has(record.enrollmentId)) initial[record.enrollmentId] = record.statusKey;
  }

  if (active.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={session.label} description={formatDateLong(session.date)} />
        <EmptyState
          icon={<CalendarCheck />}
          title="No active students"
          description="Add students to the course before you take attendance."
          action={
            <Link href={routes.students(courseId)} className="text-sm font-medium text-primary-ink hover:underline">
              Go to students
            </Link>
          }
        />
      </div>
    );
  }

  const config = bundle.settings.attendance;
  return (
    <TakeView
      key={session.id}
      courseId={courseId}
      session={{ id: session.id, label: session.label, date: session.date, topic: session.topic }}
      prevHref={prev ? routes.attendanceTake(courseId, prev.id) : null}
      nextHref={next ? routes.attendanceTake(courseId, next.id) : null}
      students={active
        .map((s) => ({ enrollmentId: s.enrollmentId, code: s.studentCode, name: s.name }))
        .sort((a, b) => compareStudentCodes(a.code, b.code))}
      initial={initial}
      statuses={config.statuses.map((s) => ({ key: s.key, code: s.code, label: s.label, color: s.color }))}
      presentKey={config.presentKey}
      readOnly={access.readOnly}
    />
  );
}
