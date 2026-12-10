import { desc, eq } from 'drizzle-orm';
import { EmailLogCard, type EmailLogEntry } from '@/components/email/email-log-card';
import { EmailStatusCard } from '@/components/email/email-status-card';
import { InvitesCard } from '@/components/email/invites-card';
import { MarksCard } from '@/components/email/marks-card';
import { PortalSettingsCard } from '@/components/email/portal-settings-card';
import { ReportCard } from '@/components/email/report-card';
import { targetValue } from '@/components/email/marks-target';
import type { EmailComponentOption, EmailItemOption, PortalStudent, SendContext, WarningStudent } from '@/components/email/types';
import { WarningCard } from '@/components/email/warning-card';
import { PageHeader } from '@/components/ui/page-header';
import { requireCourseAccess } from '@/lib/auth/guards';
import { formatDateTime } from '@/lib/dates';
import { getDb } from '@/lib/db';
import { emailLog } from '@/lib/db/schema';
import { emailBudget, emailLinksEnabled, isEmailConfigured } from '@/lib/email/mailer';
import { getEnv } from '@/lib/env';
import { routes } from '@/lib/routes';
import Link from 'next/link';
import { computeBundle, loadCourseBundle } from '@/server/queries/course-bundle';

// Sends run in batches from this page and each batch can take a while on a slow mail server.
export const maxDuration = 60;

export const metadata = { title: 'Portal and email' };

const LOG_LIMIT = 200;

export default async function PortalPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { courseId } = await params;
  const access = await requireCourseAccess(courseId, 'manage');
  const query = await searchParams;
  const emailItem = typeof query.emailItem === 'string' ? query.emailItem : null;
  const emailComponent = typeof query.emailComponent === 'string' ? query.emailComponent : null;

  const bundle = await loadCourseBundle(courseId);
  const { attendance } = computeBundle(bundle, 'staff');
  const env = getEnv();

  const [budget, logRows] = await Promise.all([
    emailBudget(),
    getDb().select().from(emailLog).where(eq(emailLog.courseId, courseId)).orderBy(desc(emailLog.createdAt)).limit(LOG_LIMIT),
  ]);

  const configured = isEmailConfigured();
  const linksEnabled = emailLinksEnabled();
  const ctx: SendContext = {
    courseId,
    canSend: configured && linksEnabled && !access.readOnly,
    remaining: budget.remaining,
  };

  const active = bundle.students.filter((s) => s.status === 'active');
  const students: PortalStudent[] = active.map((s) => ({
    enrollmentId: s.enrollmentId,
    code: s.studentCode,
    name: s.name,
    hasEmail: s.email !== null,
    hasPassword: s.hasPassword,
  }));

  const activeIds = new Set(active.map((s) => s.enrollmentId));
  const marked = new Map<string, string[]>();
  for (const mark of bundle.marks) {
    if (activeIds.has(mark.enrollmentId)) marked.set(mark.itemId, [...(marked.get(mark.itemId) ?? []), mark.enrollmentId]);
  }
  const componentNames = new Map(bundle.components.map((c) => [c.id, c.name]));
  const itemOptions: EmailItemOption[] = bundle.items.map((item) => ({
    id: item.id,
    name: item.name,
    componentId: item.componentId,
    componentName: componentNames.get(item.componentId) ?? 'Component',
    kind: item.kind,
    published: item.published,
    markedIds: marked.get(item.id) ?? [],
  }));
  const componentOptions: EmailComponentOption[] = bundle.components
    .filter((c) => itemOptions.some((i) => i.componentId === c.id))
    .map((c) => ({ id: c.id, name: c.name }));
  const initialTarget =
    emailComponent !== null && componentOptions.some((c) => c.id === emailComponent)
      ? targetValue('component', emailComponent)
      : emailItem !== null && itemOptions.some((i) => i.id === emailItem)
        ? targetValue('item', emailItem)
        : null;

  const warnings: WarningStudent[] = active
    .flatMap((s) => {
      const summary = attendance.students[s.enrollmentId];
      if (summary === undefined || !summary.belowThreshold) return [];
      return [
        {
          enrollmentId: s.enrollmentId,
          code: s.studentCode,
          name: s.name,
          hasEmail: s.email !== null,
          percent: summary.percent,
          canStillMiss: summary.canStillMiss,
        },
      ];
    })
    .sort((a, b) => (a.percent ?? -1) - (b.percent ?? -1));

  const studentsById = new Map(bundle.students.map((s) => [s.enrollmentId, s]));
  const hidden = bundle.adjustments
    .filter((a) => !a.visibleToStudent)
    .map((a) => ({
      id: a.id,
      studentName: studentsById.get(a.enrollmentId)?.name ?? 'Unknown student',
      studentCode: studentsById.get(a.enrollmentId)?.studentCode ?? '',
      points: a.points,
      reason: a.reason,
    }));

  const log: EmailLogEntry[] = logRows.map((row) => ({
    id: row.id,
    time: formatDateTime(row.createdAt.getTime(), env.timezone),
    to: row.toEmail,
    kind: row.kind,
    subject: row.subject,
    status: row.status,
    error: row.error,
  }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Portal and email" description="Choose what students see, then send logins, marks and reports." />
      <PortalSettingsCard
        courseId={courseId}
        initial={{ ...bundle.settings.portal }}
        hidden={hidden}
        readOnly={access.readOnly}
      />
      <EmailStatusCard
        courseId={courseId}
        status={{ configured, linksEnabled, remaining: budget.remaining, limit: budget.limit }}
      />
      <p className="-mt-3 text-[13px] leading-5 text-fg-muted">
        <Link href={routes.settingsEmails()} className="font-medium text-primary-ink underline-offset-2 hover:underline">
          Edit email templates
        </Link>
      </p>
      <InvitesCard ctx={ctx} students={students} />
      <MarksCard ctx={ctx} components={componentOptions} items={itemOptions} students={students} initialTarget={initialTarget} />
      <ReportCard ctx={ctx} students={students} />
      <WarningCard ctx={ctx} students={warnings} threshold={bundle.settings.attendance.threshold} />
      <EmailLogCard entries={log} />
    </div>
  );
}
