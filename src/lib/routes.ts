// Client-safe URL builders. Nobody hand-writes course URLs: add a builder here instead.

type QueryValue = string | undefined;

function segment(id: string): string {
  return encodeURIComponent(id);
}

function withQuery(path: string, params: Record<string, QueryValue>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, value);
  }
  const text = query.toString();
  return text === '' ? path : `${path}?${text}`;
}

function course(courseId: string): string {
  return `/courses/${segment(courseId)}`;
}

export type AttendanceExportKind = 'report' | 'upload';
export type GradesExportKind = 'sheet' | 'marks';
export type ExportFormat = 'csv' | 'xlsx';

export const routes = {
  // Public and account pages
  home: () => '/',
  forgot: () => '/forgot',
  reset: (token?: string) => withQuery('/reset', { token }),
  staffLogin: () => '/staff/login',
  staffForgot: () => '/staff/forgot',
  staffReset: (token?: string) => withQuery('/staff/reset', { token }),
  accountPassword: () => '/account/password',

  // Staff area
  dashboard: () => '/dashboard',
  courseNew: () => '/courses/new',
  courseImport: () => '/courses/import',
  course: (courseId: string) => course(courseId),
  students: (courseId: string) => `${course(courseId)}/students`,
  studentsImport: (courseId: string) => `${course(courseId)}/students/import`,
  student: (courseId: string, enrollmentId: string) => `${course(courseId)}/students/${segment(enrollmentId)}`,
  preview: (courseId: string, enrollmentId: string) => `${course(courseId)}/preview/${segment(enrollmentId)}`,
  attendance: (courseId: string) => `${course(courseId)}/attendance`,
  attendanceTake: (courseId: string, sessionId?: string) =>
    withQuery(`${course(courseId)}/attendance/take`, { session: sessionId }),
  attendanceGrid: (courseId: string) => `${course(courseId)}/attendance/grid`,
  attendanceImport: (courseId: string) => `${course(courseId)}/attendance/import`,
  assessments: (courseId: string) => `${course(courseId)}/assessments`,
  marks: (courseId: string, componentId?: string) => withQuery(`${course(courseId)}/marks`, { component: componentId }),
  adjustments: (courseId: string) => `${course(courseId)}/adjustments`,
  integrity: (courseId: string) => `${course(courseId)}/integrity`,
  grades: (courseId: string) => `${course(courseId)}/grades`,
  gradesSummary: (courseId: string) => `${course(courseId)}/grades/summary`,
  portal: (courseId: string, emailItemId?: string) => withQuery(`${course(courseId)}/portal`, { emailItem: emailItemId }),
  /** The portal page with a whole component picked in the marks email. */
  portalComponentEmail: (courseId: string, componentId: string) => withQuery(`${course(courseId)}/portal`, { emailComponent: componentId }),
  data: (courseId: string) => `${course(courseId)}/data`,
  courseSettings: (courseId: string) => `${course(courseId)}/settings`,
  accountSettings: () => '/settings',
  settingsStaff: () => '/settings/staff',
  settingsBackup: () => '/settings/backup',
  settingsEmails: () => '/settings/emails',
  settingsActivity: () => '/settings/activity',

  // Print views
  printAttendance: (courseId: string) => `/print${course(courseId)}/attendance`,
  printGrades: (courseId: string) => `/print${course(courseId)}/grades`,
  printSummary: (courseId: string) => `/print${course(courseId)}/summary`,
  printMarks: (courseId: string, componentId?: string) =>
    withQuery(`/print${course(courseId)}/marks`, { component: componentId }),

  // Downloads and API routes
  apiStudentsExport: (courseId: string) => `/api${course(courseId)}/students/export`,
  apiAttendanceExport: (courseId: string, options: { kind: AttendanceExportKind; format: ExportFormat }) =>
    withQuery(`/api${course(courseId)}/attendance/export`, { kind: options.kind, format: options.format }),
  apiGradesExport: (courseId: string, options: { kind: GradesExportKind; format: ExportFormat; component?: string }) =>
    withQuery(`/api${course(courseId)}/grades/export`, {
      kind: options.kind,
      format: options.format,
      component: options.component,
    }),
  apiCourseBackup: (courseId: string) => `/api${course(courseId)}/backup`,
  apiBackup: () => '/api/backup',
  apiCronDaily: () => '/api/cron/daily',

  // Student portal
  me: () => '/me',
  meCourse: (courseId: string) => `/me/${segment(courseId)}`,
  meAccount: () => '/me/account',

  // Development only
  styleguide: () => '/styleguide',
} as const;
