import { BookOpen, LayoutDashboard, Plus, Settings } from 'lucide-react';
import type { ReactNode } from 'react';
import { SignOutButton } from '@/components/auth/sign-out-buttons';
import { getEnv } from '@/lib/env';
import { routes } from '@/lib/routes';
import type { StaffNav } from '@/server/queries/nav';
import { AdminBanner } from './admin-banner';
import { AppFrame } from './app-frame';
import { BrandMark } from './brand-mark';
import { CourseSwitcher } from './course-switcher';
import { courseNavLabel } from './nav-config';
import { SideNav, type SideNavSection } from './side-nav';
import { ThemeToggle } from './theme-toggle';
import { TopBar } from './top-bar';

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '?';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return `${first}${last}`.toUpperCase();
}

function sectionsFor(nav: StaffNav): SideNavSection[] {
  const sections: SideNavSection[] = [
    { items: [{ label: 'Dashboard', href: routes.dashboard(), icon: <LayoutDashboard />, exact: true }] },
  ];
  const current = nav.courses.filter((course) => !course.archived);
  if (current.length > 0) {
    sections.push({
      title: 'Courses',
      items: current.map((course) => ({ label: courseNavLabel(course), href: routes.course(course.id), icon: <BookOpen /> })),
    });
  }
  const manage: SideNavSection['items'] = [];
  if (nav.isOwner) {
    manage.push({ label: 'New course', href: routes.courseNew(), icon: <Plus />, exact: true });
  }
  manage.push({ label: 'Settings', href: routes.accountSettings(), icon: <Settings /> });
  sections.push({ title: nav.isOwner ? 'Manage' : 'Account', items: manage });
  return sections;
}

/** Sidebar and top bar for everything under (staff-area). Server component: the nav arrives as plain data. */
export function StaffShell({ nav, children }: { nav: StaffNav; children: ReactNode }) {
  return (
    <AppFrame
      sidebar={
        <SideNav
          header={<BrandMark subtitle={getEnv().institutionName} />}
          sections={sectionsFor(nav)}
          footer={
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2.5 px-1">
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-ink"
                >
                  {initialsOf(nav.person.name)}
                </span>
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-sm font-medium text-fg">{nav.person.name}</p>
                  <p className="truncate text-xs text-fg-muted">{nav.person.email}</p>
                </div>
              </div>
              <SignOutButton size="sm" className="w-full justify-start!" />
            </div>
          }
        />
      }
      topBar={
        <TopBar
          left={<CourseSwitcher courses={nav.courses} />}
          right={<ThemeToggle />}
        />
      }
    >
      {nav.warnAdminPassword ? <AdminBanner /> : null}
      {children}
    </AppFrame>
  );
}
