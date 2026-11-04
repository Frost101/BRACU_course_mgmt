'use client';

import { Send } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAction } from '@/components/ui/use-action';
import { sendTestEmail } from '@/server/actions/account';

type Props = {
  configured: boolean;
  linksEnabled: boolean;
  budget: { limit: number; sent: number; remaining: number };
  ownerEmail: string;
};

export function EmailStatusCard({ configured, linksEnabled, budget, ownerEmail }: Props) {
  const { run, pending } = useAction(sendTestEmail, { successMessage: (data) => `Test email sent to ${data.sentTo}.` });

  return (
    <Card
      title="Email"
      description="Used for student passwords, mark emails and reset links."
      actions={
        configured ? (
          <Badge tone="accent" dot>
            Email is set up
          </Badge>
        ) : (
          <Badge tone="warning" dot>
            Not set up
          </Badge>
        )
      }
    >
      <div className="flex flex-col gap-4 text-sm">
        {configured ? (
          <>
            <p className="text-fg-muted tnum">
              {budget.remaining} of {budget.limit} emails left in the last 24 hours ({budget.sent} sent).
            </p>
            {linksEnabled ? null : (
              <p className="text-warning">
                Set <span className="font-mono">APP_URL</span> to your public address. Without it, emails that contain links are turned off.
              </p>
            )}
            <div>
              <Button variant="secondary" onClick={() => void run({})} loading={pending}>
                <Send aria-hidden="true" />
                Send test email
              </Button>
              <p className="mt-2 text-[13px] leading-5 text-fg-muted">Goes to {ownerEmail}.</p>
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-2 text-fg-muted">
            <p>
              Add these environment variables, then redeploy: <span className="font-mono text-fg">SMTP_HOST</span>,{' '}
              <span className="font-mono text-fg">SMTP_PORT</span>, <span className="font-mono text-fg">SMTP_USER</span>,{' '}
              <span className="font-mono text-fg">SMTP_PASS</span>, <span className="font-mono text-fg">SMTP_FROM</span> and{' '}
              <span className="font-mono text-fg">APP_URL</span>.
            </p>
            <p>
              For Gmail use <span className="font-mono text-fg">smtp.gmail.com</span>, port <span className="font-mono text-fg">465</span>, your
              address and a 16-character app password. Gmail needs 2-Step Verification first.
            </p>
            <p>Until then, use the credentials file on the Students page and share passwords yourself.</p>
          </div>
        )}
      </div>
    </Card>
  );
}
