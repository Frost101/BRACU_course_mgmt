import 'server-only';
import { listAccessibleCourses } from '@/lib/auth/guards';
import { shouldWarnAdminPassword } from '@/lib/auth/bootstrap';
import type { Capability, SafeStaff } from '@/lib/auth/types';

export type NavCourse = {
  id: string;
  code: string;
  title: string;
  section: string;
  semester: string;
  archived: boolean;
  caps: Capability[];
};

export type StaffNav = {
  person: { name: string; email: string };
  isOwner: boolean;
  /** Every course the person can open, active ones first. The sidebar hides archived ones. */
  courses: NavCourse[];
  warnAdminPassword: boolean;
};

/** Everything the staff shell needs, as plain data. Layout only, so it is UX and never a security check. */
export async function loadStaffNav(staff: SafeStaff): Promise<StaffNav> {
  const rows = await listAccessibleCourses(staff);
  return {
    person: { name: staff.name, email: staff.email },
    isOwner: staff.role === 'owner',
    courses: rows.map((row) => ({
      id: row.id,
      code: row.code,
      title: row.title,
      section: row.section,
      semester: row.semester,
      archived: row.archived,
      caps: row.caps,
    })),
    warnAdminPassword: shouldWarnAdminPassword(staff),
  };
}
