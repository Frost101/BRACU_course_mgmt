import { loadStaffList } from '@/components/settings/staff-data';
import { StaffTable } from '@/components/settings/staff-table';
import { requireOwner } from '@/lib/auth/guards';
import { appLink, isEmailConfigured } from '@/lib/email/mailer';
import { routes } from '@/lib/routes';

export const metadata = { title: 'Staff' };

export default async function StaffPage() {
  const owner = await requireOwner();
  const { rows, courseOptions } = await loadStaffList();
  const emailReady = isEmailConfigured() && appLink(routes.staffLogin()) !== null;

  return (
    <StaffTable
      rows={rows}
      courseOptions={courseOptions}
      emailReady={emailReady}
      currentStaffId={owner.id}
    />
  );
}
