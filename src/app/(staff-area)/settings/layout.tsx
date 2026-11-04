import type { ReactNode } from 'react';
import { LinkTabs } from '@/components/ui/link-tabs';
import { settingsTabsFor } from '@/components/shell/nav-config';
import { requireStaff } from '@/lib/auth/guards';

// UX only: the tabs follow the role. Each settings page runs its own guard.
export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const staff = await requireStaff();
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <p className="text-xl leading-7 font-semibold tracking-tight text-fg">Settings</p>
        <LinkTabs items={settingsTabsFor(staff.role)} aria-label="Settings sections" />
      </div>
      <div>{children}</div>
    </div>
  );
}
