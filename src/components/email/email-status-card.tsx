import { Mail, MailWarning } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { routes } from '@/lib/routes';

export type EmailStatus = {
  configured: boolean;
  linksEnabled: boolean;
  remaining: number;
  limit: number;
};

/** Whether emails can go out, how many are left today and what to do when they cannot. */
export function EmailStatusCard({ courseId, status }: { courseId: string; status: EmailStatus }) {
  const ready = status.configured && status.linksEnabled;
  return (
    <Card
      title="Email status"
      actions={
        ready ? (
          <Badge tone="accent" dot>
            Email is set up
          </Badge>
        ) : (
          <Badge tone="warning" dot>
            Email is not set up
          </Badge>
        )
      }
    >
      {ready ? (
        <div className="flex items-start gap-3">
          <Mail aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-accent-ink" />
          <p className="text-sm leading-6 text-fg-muted">
            <span className="tnum font-medium text-fg">{status.remaining}</span> emails left today (limit {status.limit} in 24
            hours). Emails are sent in batches of 8 from your browser, so keep this page open during a send.
          </p>
        </div>
      ) : (
        <div className="flex items-start gap-3">
          <MailWarning aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-warning" />
          <div className="flex flex-col gap-2 text-sm leading-6 text-fg-muted">
            {!status.configured ? (
              <p>
                Set <code className="font-mono text-[13px] text-fg">SMTP_HOST</code>,{' '}
                <code className="font-mono text-[13px] text-fg">SMTP_USER</code> and{' '}
                <code className="font-mono text-[13px] text-fg">SMTP_PASS</code> in the environment, then redeploy.{' '}
                <code className="font-mono text-[13px] text-fg">SMTP_PORT</code> and{' '}
                <code className="font-mono text-[13px] text-fg">SMTP_FROM</code> are optional.
              </p>
            ) : null}
            {!status.linksEnabled ? (
              <p>
                Set <code className="font-mono text-[13px] text-fg">APP_URL</code> to the address of this site so emails can carry
                links.
              </p>
            ) : null}
            <p>
              The send buttons below stay off until then. You can still give students their logins:{' '}
              <Link href={routes.students(courseId)} className="font-medium text-primary-ink hover:underline">
                open Students
              </Link>
              , select students and choose Download credentials to get a CSV.
            </p>
          </div>
        </div>
      )}
    </Card>
  );
}
