import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { StaffShell } from '@/components/shell/staff-shell';
import { getCurrentUser } from '@/lib/auth/session';
import { routes } from '@/lib/routes';
import { loadStaffNav } from '@/server/queries/nav';

// Layouts do not re-run on client navigation, so this is a UX redirect only. Every page guards itself.
export default async function StaffAreaLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (user === null || user.type !== 'staff') redirect(routes.staffLogin());
  if (user.staff.mustChangePassword) redirect(routes.accountPassword());
  const nav = await loadStaffNav(user.staff);
  return <StaffShell nav={nav}>{children}</StaffShell>;
}
