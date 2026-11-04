import { ChangePasswordForm } from '@/components/auth/change-password-form';
import { SignOutAllButton } from '@/components/auth/sign-out-buttons';
import { EmailStatusCard } from '@/components/settings/email-status-card';
import { ProfileCard } from '@/components/settings/profile-card';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { requireStaff } from '@/lib/auth/guards';
import { emailBudget, emailLinksEnabled, isEmailConfigured } from '@/lib/email/mailer';

export const metadata = { title: 'Account' };

export default async function AccountSettingsPage() {
  const staff = await requireStaff();
  const isOwner = staff.role === 'owner';
  const budget = isOwner ? await emailBudget() : null;

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <PageHeader title="Account" description="Your own sign-in details." />
      <ProfileCard name={staff.name} email={staff.email} />
      <Card title="Password" description="Changing it signs you out on other devices.">
        <ChangePasswordForm username={staff.email} minLength={12} />
      </Card>
      <Card title="Sessions" description="Sign out here and on every other browser or phone.">
        <SignOutAllButton />
      </Card>
      {isOwner && budget !== null ? (
        <EmailStatusCard
          configured={isEmailConfigured()}
          linksEnabled={emailLinksEnabled()}
          budget={budget}
          ownerEmail={staff.email}
        />
      ) : null}
    </div>
  );
}
