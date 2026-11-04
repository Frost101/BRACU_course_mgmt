// Client-safe: types only.
import type { CourseRow, StaffRow, StudentRow } from '@/lib/db/schema';
import type { CourseSettings } from '@/lib/settings/course-settings';

export type SafeStaff = Omit<StaffRow, 'passwordHash'>;
export type SafeStudent = Omit<StudentRow, 'passwordHash'>;

export type Capability = 'view' | 'attendance' | 'marks' | 'manage';

export type CurrentUser =
  | { type: 'staff'; staff: SafeStaff; sessionId: string }
  | { type: 'student'; student: SafeStudent; sessionId: string };

export type CourseAccess = {
  staff: SafeStaff;
  course: CourseRow;
  settings: CourseSettings;
  caps: Capability[];
  readOnly: boolean;
};
