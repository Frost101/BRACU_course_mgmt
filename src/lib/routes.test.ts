import { describe, expect, it } from 'vitest';
import { routes } from './routes';

describe('routes', () => {
  it('builds public and account pages', () => {
    expect(routes.home()).toBe('/');
    expect(routes.forgot()).toBe('/forgot');
    expect(routes.reset()).toBe('/reset');
    expect(routes.reset('a-b_c')).toBe('/reset?token=a-b_c');
    expect(routes.staffLogin()).toBe('/staff/login');
    expect(routes.staffForgot()).toBe('/staff/forgot');
    expect(routes.staffReset('tok')).toBe('/staff/reset?token=tok');
    expect(routes.accountPassword()).toBe('/account/password');
  });

  it('builds staff pages', () => {
    const id = 'c1';
    expect(routes.dashboard()).toBe('/dashboard');
    expect(routes.courseNew()).toBe('/courses/new');
    expect(routes.courseImport()).toBe('/courses/import');
    expect(routes.course(id)).toBe('/courses/c1');
    expect(routes.students(id)).toBe('/courses/c1/students');
    expect(routes.studentsImport(id)).toBe('/courses/c1/students/import');
    expect(routes.student(id, 'e1')).toBe('/courses/c1/students/e1');
    expect(routes.preview(id, 'e1')).toBe('/courses/c1/preview/e1');
    expect(routes.attendance(id)).toBe('/courses/c1/attendance');
    expect(routes.attendanceGrid(id)).toBe('/courses/c1/attendance/grid');
    expect(routes.assessments(id)).toBe('/courses/c1/assessments');
    expect(routes.adjustments(id)).toBe('/courses/c1/adjustments');
    expect(routes.integrity(id)).toBe('/courses/c1/integrity');
    expect(routes.grades(id)).toBe('/courses/c1/grades');
    expect(routes.gradesSummary(id)).toBe('/courses/c1/grades/summary');
    expect(routes.data(id)).toBe('/courses/c1/data');
    expect(routes.courseSettings(id)).toBe('/courses/c1/settings');
    expect(routes.accountSettings()).toBe('/settings');
    expect(routes.settingsStaff()).toBe('/settings/staff');
    expect(routes.settingsBackup()).toBe('/settings/backup');
    expect(routes.settingsActivity()).toBe('/settings/activity');
  });

  it('adds optional query parameters only when given', () => {
    expect(routes.attendanceTake('c1')).toBe('/courses/c1/attendance/take');
    expect(routes.attendanceTake('c1', 's1')).toBe('/courses/c1/attendance/take?session=s1');
    expect(routes.marks('c1')).toBe('/courses/c1/marks');
    expect(routes.marks('c1', 'k1')).toBe('/courses/c1/marks?component=k1');
    expect(routes.portal('c1')).toBe('/courses/c1/portal');
    expect(routes.portal('c1', 'i1')).toBe('/courses/c1/portal?emailItem=i1');
    expect(routes.portalComponentEmail('c1', 'm1')).toBe('/courses/c1/portal?emailComponent=m1');
  });

  it('builds print views', () => {
    expect(routes.printAttendance('c1')).toBe('/print/courses/c1/attendance');
    expect(routes.printGrades('c1')).toBe('/print/courses/c1/grades');
    expect(routes.printSummary('c1')).toBe('/print/courses/c1/summary');
    expect(routes.printMarks('c1')).toBe('/print/courses/c1/marks');
    expect(routes.printMarks('c1', 'k1')).toBe('/print/courses/c1/marks?component=k1');
  });

  it('builds api routes with their query parameters', () => {
    expect(routes.apiStudentsExport('c1')).toBe('/api/courses/c1/students/export');
    expect(routes.apiAttendanceExport('c1', { kind: 'upload', format: 'xlsx' })).toBe(
      '/api/courses/c1/attendance/export?kind=upload&format=xlsx',
    );
    expect(routes.apiGradesExport('c1', { kind: 'sheet', format: 'csv' })).toBe('/api/courses/c1/grades/export?kind=sheet&format=csv');
    expect(routes.apiGradesExport('c1', { kind: 'marks', format: 'csv', component: 'k1' })).toBe(
      '/api/courses/c1/grades/export?kind=marks&format=csv&component=k1',
    );
    expect(routes.apiCourseBackup('c1')).toBe('/api/courses/c1/backup');
    expect(routes.apiBackup()).toBe('/api/backup');
    expect(routes.apiCronDaily()).toBe('/api/cron/daily');
  });

  it('builds student portal and development pages', () => {
    expect(routes.me()).toBe('/me');
    expect(routes.meCourse('c1')).toBe('/me/c1');
    expect(routes.meAccount()).toBe('/me/account');
    expect(routes.styleguide()).toBe('/styleguide');
  });

  it('encodes ids in paths and query values', () => {
    expect(routes.course('a/b c')).toBe('/courses/a%2Fb%20c');
    expect(routes.student('a?b', '#x')).toBe('/courses/a%3Fb/students/%23x');
    expect(routes.attendanceTake('c1', 'a&b=c')).toBe('/courses/c1/attendance/take?session=a%26b%3Dc');
    expect(routes.printMarks('a/b', 'x y')).toBe('/print/courses/a%2Fb/marks?component=x+y');
  });
});
