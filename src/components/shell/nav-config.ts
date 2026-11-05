// Client-safe: no server imports. Tab lists for the course and settings areas.
import type { LinkTabItem } from '@/components/ui/link-tabs';
import type { Capability } from '@/lib/auth/types';
import { routes } from '@/lib/routes';

export type CourseTabDef = {
  key: string;
  label: string;
  /** Needs the course id and the course must be shown only with this capability. */
  cap: Capability;
  href: (courseId: string) => string;
  exact?: boolean;
};

/** PLAN 11 order. Overview and Students need view, Attendance and Marks their own flag, the rest manage. */
export const COURSE_TABS: readonly CourseTabDef[] = [
  { key: 'overview', label: 'Overview', cap: 'view', href: routes.course, exact: true },
  { key: 'students', label: 'Students', cap: 'view', href: routes.students },
  { key: 'attendance', label: 'Attendance', cap: 'attendance', href: routes.attendance },
  { key: 'assessments', label: 'Assessments', cap: 'manage', href: routes.assessments },
  { key: 'marks', label: 'Marks', cap: 'marks', href: (id) => routes.marks(id) },
  { key: 'bonus', label: 'Bonus', cap: 'manage', href: routes.adjustments },
  { key: 'integrity', label: 'Integrity', cap: 'manage', href: routes.integrity },
  { key: 'grades', label: 'Grades', cap: 'manage', href: routes.grades },
  { key: 'portal', label: 'Portal', cap: 'manage', href: (id) => routes.portal(id) },
  { key: 'data', label: 'Data', cap: 'manage', href: routes.data },
  { key: 'settings', label: 'Settings', cap: 'manage', href: routes.courseSettings },
];

export type StaffRole = 'owner' | 'assistant';

export type SettingsTabDef = {
  key: string;
  label: string;
  ownerOnly: boolean;
  href: () => string;
  exact?: boolean;
};

export const SETTINGS_TABS: readonly SettingsTabDef[] = [
  { key: 'account', label: 'Account', ownerOnly: false, href: routes.accountSettings, exact: true },
  { key: 'staff', label: 'Staff', ownerOnly: true, href: routes.settingsStaff },
  { key: 'emails', label: 'Email templates', ownerOnly: true, href: routes.settingsEmails },
  { key: 'backup', label: 'Backup', ownerOnly: true, href: routes.settingsBackup },
];

/** Tabs the caps allow, ready for LinkTabs. */
export function courseTabsFor(courseId: string, caps: readonly Capability[]): LinkTabItem[] {
  return COURSE_TABS.filter((tab) => caps.includes(tab.cap)).map((tab) => ({
    label: tab.label,
    href: tab.href(courseId),
    exact: tab.exact,
  }));
}

/** Settings tabs for a role. Everyone gets Account, only the owner gets the rest. */
export function settingsTabsFor(role: StaffRole): LinkTabItem[] {
  return SETTINGS_TABS.filter((tab) => role === 'owner' || !tab.ownerOnly).map((tab) => ({
    label: tab.label,
    href: tab.href(),
    exact: tab.exact,
  }));
}

/** Sidebar and switcher label, for example "CSE220 · Sec 17". */
export function courseNavLabel(course: { code: string; section: string }): string {
  return `${course.code} · Sec ${course.section}`;
}
