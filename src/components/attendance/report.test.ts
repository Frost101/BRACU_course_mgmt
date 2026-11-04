import { describe, expect, it } from 'vitest';
import { computeAttendance } from '@/lib/attendance';
import { DEFAULT_COURSE_SETTINGS } from '@/lib/settings/course-settings';
import { buildReportData, columnHeading, dayMonth, idCell, reportCells, toCsvRows, uploadCells } from './report';

const config = DEFAULT_COURSE_SETTINGS.attendance;
const sessions = [
  { id: 's1', date: '2026-10-04', label: 'Lec-1', counts: true, position: 1 },
  { id: 's2', date: '2026-10-06', label: 'Lec-2', counts: true, position: 2 },
  { id: 's3', date: '2026-10-11', label: 'Lec-3', counts: true, position: 3 },
];
const students = [
  { enrollmentId: 'e1', studentCode: '24301102', name: 'Maya Rahman' },
  { enrollmentId: 'e2', studentCode: '1000054135', name: 'Omar Khan' },
];
const records = [
  { sessionId: 's1', enrollmentId: 'e1', statusKey: 'P' },
  { sessionId: 's1', enrollmentId: 'e2', statusKey: 'A' },
  { sessionId: 's2', enrollmentId: 'e1', statusKey: 'L' },
];
const result = computeAttendance({
  sessions,
  records,
  enrollments: students.map((s) => ({ id: s.enrollmentId, status: 'active' as const })),
  config,
});
const course = { code: 'CSE220', title: 'Data Structures', section: '1', semester: 'Fall 2026', facultyName: 'Dr. Example' };
const base = {
  institution: 'BRAC University',
  course,
  students,
  sessions,
  heldSessionIds: result.heldSessionIds,
  records,
  config,
};

describe('helpers', () => {
  it('formats the column heading like the sheet', () => {
    expect(dayMonth('2026-10-04')).toBe('04/10');
    expect(columnHeading({ label: 'Lec-1', shortDate: '04/10' })).toBe('Lec-1 (04/10)');
  });
  it('keeps numeric IDs as numbers', () => {
    expect(idCell('24301102')).toBe(24301102);
    expect(idCell('1000054135')).toBe(1000054135);
    expect(idCell('A-12')).toBe('A-12');
  });
});

describe('report', () => {
  const data = buildReportData({ ...base, summaries: result.students });

  it('has one column per held session only', () => {
    expect(data.columns.map((c) => c.id)).toEqual(['s1', 's2']);
  });

  it('shows codes, blanks for no record, and the summary', () => {
    const first = data.rows[0];
    const second = data.rows[1];
    expect(first?.cells.map((c) => c?.code)).toEqual(['1', 'L']);
    expect(second?.cells.map((c) => c?.code)).toEqual(['0', undefined]);
    expect(first).toMatchObject({ total: 2, attended: 2, percent: 100, remark: 'Very Good' });
    expect(second).toMatchObject({ total: 2, attended: 0, percent: 0, remark: 'Barred', belowThreshold: true });
  });

  it('builds the rows with a course block and a header', () => {
    const rows = reportCells(data);
    expect(rows[0]).toEqual([{ value: 'BRAC University', bold: true }]);
    expect(rows[1]).toEqual(['CSE220 - Data Structures']);
    const headerIndex = rows.findIndex((r) => r[0] && typeof r[0] === 'object' && 'value' in r[0] && r[0].value === 'Sl');
    expect(headerIndex).toBeGreaterThan(3);
    const header = rows[headerIndex] ?? [];
    expect(header.map((c) => (c && typeof c === 'object' && 'value' in c ? c.value : c))).toEqual([
      'Sl', 'ID', 'Name', 'Lec-1 (04/10)', 'Lec-2 (06/10)', 'Total classes', 'Attended', 'Percentage', 'Remark',
    ]);
    expect(rows[headerIndex + 1]).toEqual([1, 24301102, 'Maya Rahman', 1, 'L', 2, 2, 100, 'Very Good']);
    expect(rows[headerIndex + 2]).toEqual([2, 1000054135, 'Omar Khan', 0, null, 2, 0, 0, 'Barred']);
  });
});

describe('upload', () => {
  const rows = uploadCells(base);

  it('puts the course details in column C and the table at row 9', () => {
    expect(rows[0]).toEqual([null, null, 'BRAC University']);
    expect(rows[2]).toEqual([null, null, 'Session:FALL 2026']);
    expect(rows[3]).toEqual([null, null, 'Academic Degree Undergraduate']);
    expect(rows[4]).toEqual([null, null, 'Course: CSE220 - 1']);
    expect(rows[8]).toEqual(['Student Id', 'Name', { date: '2026-10-04' }, { date: '2026-10-06' }]);
  });

  it('writes export values and 0 for no record from row 10', () => {
    expect(rows[9]).toEqual([24301102, 'Maya Rahman', 1, 1]);
    expect(rows[10]).toEqual([1000054135, 'Omar Khan', 0, 0]);
    expect(rows).toHaveLength(11);
  });

  it('turns dates into ISO text for CSV', () => {
    expect(toCsvRows(rows)[8]).toEqual(['Student Id', 'Name', '2026-10-04', '2026-10-06']);
  });
});
