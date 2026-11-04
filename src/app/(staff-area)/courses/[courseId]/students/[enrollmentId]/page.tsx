import { ArrowLeft, CalendarX, ClipboardList } from 'lucide-react';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { EnrollmentStatusBadge } from '@/components/roster/enrollment-status-badge';
import { StudentDetailActions } from '@/components/roster/student-detail-actions';
import { Badge } from '@/components/ui/badge';
import { BandBadge } from '@/components/ui/band-badge';
import { ButtonLink } from '@/components/ui/button-link';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { StatusChip } from '@/components/ui/status-chip';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { requireCourseAccess } from '@/lib/auth/guards';
import { formatDateShort, formatDateTime } from '@/lib/dates';
import { appLink, isEmailConfigured } from '@/lib/email/mailer';
import { getEnv } from '@/lib/env';
import { fmt, fmtPercent } from '@/lib/format';
import { routes } from '@/lib/routes';
import { computeBundle, loadCourseBundle, type CourseBundle } from '@/server/queries/course-bundle';

// Password resets from this page may send email.
export const maxDuration = 60;

export const metadata = { title: 'Student' };

const BLANK = <span className="text-fg-faint">-</span>;

export default async function StudentDetailPage({
  params,
}: {
  params: Promise<{ courseId: string; enrollmentId: string }>;
}) {
  const { courseId, enrollmentId } = await params;
  const access = await requireCourseAccess(courseId, 'view');
  const canManage = access.caps.includes('manage');
  const canEdit = canManage && !access.readOnly;
  const showAttendance = canManage || access.caps.includes('attendance');
  const showMarks = canManage || access.caps.includes('marks');

  const bundle = await loadCourseBundle(courseId);
  const student = bundle.students.find((row) => row.enrollmentId === enrollmentId);
  if (!student) notFound();

  const computed = showAttendance || showMarks ? computeBundle(bundle, 'staff') : null;
  const timezone = getEnv().timezone;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <ButtonLink href={routes.students(courseId)} variant="ghost" size="sm" className="-ml-3">
          <ArrowLeft aria-hidden="true" />
          Students
        </ButtonLink>
      </div>
      <PageHeader
        title={student.name}
        description={
          <>
            ID <span className="font-mono">{student.studentCode}</span>
          </>
        }
        actions={
          canManage ? (
            <StudentDetailActions
              courseId={courseId}
              canEdit={canEdit}
              emailReady={isEmailConfigured() && appLink(routes.home()) !== null}
              student={{
                enrollmentId: student.enrollmentId,
                studentCode: student.studentCode,
                name: student.name,
                email: student.email,
                serial: student.serial,
                note: student.note,
              }}
            />
          ) : null
        }
      />

      <Card title="Profile">
        <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          <Detail label="Name">{student.name}</Detail>
          <Detail label="ID">
            <span className="font-mono">{student.studentCode}</span>
          </Detail>
          <Detail label="Email">{student.email ? <span className="break-all">{student.email}</span> : BLANK}</Detail>
          <Detail label="Status">
            <EnrollmentStatusBadge status={student.status} />
          </Detail>
          <Detail label="Sl">{student.serial ?? BLANK}</Detail>
          {canManage ? (
            <Detail label="Portal">
              {student.hasPassword
                ? student.lastLoginAt === null
                  ? 'Password set, never signed in'
                  : `Last sign in ${formatDateTime(student.lastLoginAt, timezone)}`
                : 'Password not set'}
            </Detail>
          ) : null}
          {canManage ? (
            <Detail label="Note" className="sm:col-span-2 lg:col-span-3">
              {student.note ? <span className="whitespace-pre-wrap">{student.note}</span> : BLANK}
            </Detail>
          ) : null}
        </dl>
      </Card>

      {showAttendance && computed ? <AttendanceSection bundle={bundle} enrollmentId={enrollmentId} computed={computed} /> : null}
      {showMarks && computed ? <MarksSection bundle={bundle} enrollmentId={enrollmentId} computed={computed} /> : null}
    </div>
  );
}

function Detail({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <dt className="text-[13px] font-medium text-fg-muted">{label}</dt>
      <dd className="mt-1 text-sm text-fg">{children}</dd>
    </div>
  );
}

type Computed = ReturnType<typeof computeBundle>;

function AttendanceSection({ bundle, enrollmentId, computed }: { bundle: CourseBundle; enrollmentId: string; computed: Computed }) {
  const statuses = bundle.settings.attendance.statuses;
  const result = computed.attendance.students[enrollmentId];
  const held = new Set(computed.attendance.heldSessionIds);
  const sessions = bundle.sessions.filter((session) => held.has(session.id));
  const records = new Map(bundle.attendance.filter((r) => r.enrollmentId === enrollmentId).map((r) => [r.sessionId, r.statusKey]));
  const statusOf = new Map(statuses.map((status) => [status.key, status]));

  return (
    <Card
      title="Attendance"
      description={sessions.length === 0 ? undefined : `${sessions.length} ${sessions.length === 1 ? 'class' : 'classes'} held.`}
      padding="none"
    >
      {sessions.length === 0 || !result ? (
        <div className="px-4 pb-5 sm:px-5">
          <EmptyState icon={<CalendarX />} title="No classes held yet" description="Attendance shows here after you take it for a class." className="border-0 bg-transparent py-8" />
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-8 gap-y-4 px-4 py-4 sm:px-5">
            <div>
              <div className="text-[13px] font-medium text-fg-muted">Attendance rate</div>
              <div className="mt-1 flex flex-wrap items-center gap-3">
                <span className="tnum text-[28px] leading-9 font-semibold tracking-tight text-fg">{result.percent === null ? '-' : fmtPercent(result.percent)}</span>
                {result.band ? <BandBadge tone={result.band.tone} label={result.band.label} /> : null}
              </div>
            </div>
            <ul className="flex flex-wrap gap-x-6 gap-y-3">
              {statuses.map((status) => (
                <li key={status.key} className="flex items-center gap-2">
                  <StatusChip code={status.code} label={status.label} color={status.color} size="sm" />
                  <span className="tnum text-sm font-semibold text-fg">{result.countsByStatus[status.key] ?? 0}</span>
                </li>
              ))}
              {result.unmarked > 0 ? (
                <li className="flex items-center gap-2">
                  <Badge tone="neutral">Unmarked</Badge>
                  <span className="tnum text-sm font-semibold text-fg">{result.unmarked}</span>
                </li>
              ) : null}
            </ul>
          </div>
          <Table containerClassName="border-t border-line max-h-[28rem]">
            <THead className="sticky top-0 z-10">
              <TR>
                <TH>Date</TH>
                <TH>Class</TH>
                <TH>Status</TH>
              </TR>
            </THead>
            <TBody>
              {sessions.map((session) => {
                const status = statusOf.get(records.get(session.id) ?? '');
                return (
                  <TR key={session.id}>
                    <TD className="whitespace-nowrap">{formatDateShort(session.date)}</TD>
                    <TD>
                      {session.label}
                      {session.topic ? <span className="text-fg-muted"> {session.topic}</span> : null}
                      {!session.counts ? <span className="text-fg-muted"> (not counted)</span> : null}
                    </TD>
                    <TD>
                      {status ? <StatusChip code={status.code} label={status.label} color={status.color} size="sm" /> : <span className="text-fg-muted">Unmarked</span>}
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </>
      )}
    </Card>
  );
}

function MarksSection({ bundle, enrollmentId, computed }: { bundle: CourseBundle; enrollmentId: string; computed: Computed }) {
  const result = computed.grades.results[enrollmentId];
  const scores = new Map(bundle.marks.filter((mark) => mark.enrollmentId === enrollmentId).map((mark) => [mark.itemId, mark.score]));

  return (
    <Card title="Marks" padding="none">
      {bundle.components.length === 0 ? (
        <div className="px-4 pb-5 sm:px-5">
          <EmptyState icon={<ClipboardList />} title="No assessments yet" description="Marks show here after you set up assessments." className="border-0 bg-transparent py-8" />
        </div>
      ) : (
        <div className="divide-y divide-line">
          {bundle.components.map((component) => {
            const componentItems = bundle.items.filter((item) => item.componentId === component.id);
            const componentResult = result?.components.find((entry) => entry.componentId === component.id);
            return (
              <section key={component.id} aria-label={component.name}>
                <div className="flex flex-wrap items-baseline justify-between gap-2 bg-canvas-subtle px-4 py-2.5 sm:px-5">
                  <h3 className="text-sm font-semibold text-fg">{component.name}</h3>
                  {componentResult ? (
                    <p className="tnum text-sm text-fg-muted">
                      <span className="font-semibold text-fg">{fmt(componentResult.score)}</span> out of {fmt(component.weight)}
                    </p>
                  ) : null}
                </div>
                {componentItems.length === 0 ? (
                  <p className="px-4 py-3 text-sm text-fg-muted sm:px-5">No items.</p>
                ) : (
                  <Table>
                    <TBody>
                      {componentItems.map((item) => {
                        const score = scores.get(item.id);
                        return (
                          <TR key={item.id}>
                            <TD className="min-w-36">
                              {item.name}
                              {item.kind === 'bonus' ? <span className="text-fg-muted"> (bonus)</span> : null}
                            </TD>
                            <TD className="tnum w-36 text-right whitespace-nowrap">
                              {score === undefined ? (
                                <span className="text-fg-faint">-</span>
                              ) : (
                                <>
                                  <span className="font-semibold">{fmt(score)}</span>
                                  <span className="text-fg-muted"> out of {fmt(item.maxMarks)}</span>
                                </>
                              )}
                            </TD>
                            <TD className="w-36 text-right">
                              <Badge tone={item.published ? 'accent' : 'neutral'}>{item.published ? 'Published' : 'Not published'}</Badge>
                            </TD>
                          </TR>
                        );
                      })}
                    </TBody>
                  </Table>
                )}
              </section>
            );
          })}
        </div>
      )}
    </Card>
  );
}
