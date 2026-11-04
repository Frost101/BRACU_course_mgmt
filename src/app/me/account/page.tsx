import { ChangePasswordForm } from '@/components/auth/change-password-form';
import { SignOutAllButton } from '@/components/auth/sign-out-buttons';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { requireStudent } from '@/lib/auth/guards';

export const metadata = { title: 'Account' };

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:gap-6">
      <dt className="text-[13px] font-medium text-fg-muted sm:w-28 sm:shrink-0">{label}</dt>
      <dd className="min-w-0 text-sm break-words text-fg">{children}</dd>
    </div>
  );
}

export default async function StudentAccountPage() {
  const student = await requireStudent();

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <PageHeader title="Account" description="Your details and sign-in settings." />
      <Card title="Your details" description="Ask your teacher if something here is wrong.">
        <dl className="divide-y divide-line">
          <Row label="Name">{student.name}</Row>
          <Row label="Student ID">
            <span className="font-mono">{student.studentCode}</span>
          </Row>
          <Row label="Email">{student.email ?? <span className="text-fg-faint">-</span>}</Row>
        </dl>
      </Card>
      <Card title="Change password" description="Your other devices will be signed out.">
        <ChangePasswordForm username={student.email ?? student.studentCode} minLength={8} />
      </Card>
      <Card title="Devices" description="Sign out everywhere if you lost a phone or used a shared computer.">
        <SignOutAllButton />
      </Card>
    </div>
  );
}
