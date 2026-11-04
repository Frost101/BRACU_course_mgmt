// Client-safe: builds the attendance report and the university upload sheet from plain data. No I/O.
import { statusByKey, type AttendanceConfig, type ARecord, type StudentAttendance } from '@/lib/attendance';
import type { CsvCell } from '@/lib/csv';
import type { XlsxCell } from '@/lib/xlsx/write';

export type ReportCourse = {
  code: string;
  title: string;
  section: string;
  semester: string;
  facultyName: string;
};
export type ReportStudent = { enrollmentId: string; studentCode: string; name: string };
export type ReportSession = { id: string; date: string; label: string };

export type ReportInput = {
  institution: string;
  course: ReportCourse;
  /** Active students in roster order. */
  students: readonly ReportStudent[];
  /** Counted sessions in date order. Only held ones (see heldSessionIds) become columns. */
  sessions: readonly ReportSession[];
  heldSessionIds: readonly string[];
  records: readonly ARecord[];
  summaries: Readonly<Record<string, StudentAttendance>>;
  config: Pick<AttendanceConfig, 'statuses' | 'threshold'>;
};

export type ReportColumn = { id: string; label: string; date: string; shortDate: string };
export type ReportCell = { code: string; zeroCredit: boolean };
export type ReportRow = {
  sl: number;
  studentCode: string;
  name: string;
  cells: Array<ReportCell | null>;
  total: number;
  attended: number;
  percent: number | null;
  remark: string;
  belowThreshold: boolean;
};
export type ReportData = {
  institution: string;
  course: ReportCourse;
  columns: ReportColumn[];
  rows: ReportRow[];
};

/** '2026-10-04' gives '04/10'. */
export function dayMonth(iso: string): string {
  const [, month, day] = iso.split('-');
  return month && day ? `${day}/${month}` : iso;
}

/** 'Lec-1 (04/10)', the column heading the sheet uses. */
export function columnHeading(column: Pick<ReportColumn, 'label' | 'shortDate'>): string {
  return `${column.label} (${column.shortDate})`;
}

/** Numeric IDs go out as numbers so spreadsheets do not flag them as text. */
export function idCell(code: string): string | number {
  return /^\d{1,15}$/.test(code) ? Number(code) : code;
}

export function buildReportData(input: ReportInput): ReportData {
  const held = new Set(input.heldSessionIds);
  const sessions = input.sessions.filter((s) => held.has(s.id));
  const columns: ReportColumn[] = sessions.map((s) => ({
    id: s.id,
    label: s.label,
    date: s.date,
    shortDate: dayMonth(s.date),
  }));

  const keyOf = new Map<string, string>();
  for (const record of input.records) keyOf.set(`${record.sessionId}:${record.enrollmentId}`, record.statusKey);

  const rows: ReportRow[] = input.students.map((student, index) => {
    const summary = input.summaries[student.enrollmentId];
    const cells = sessions.map((session): ReportCell | null => {
      const key = keyOf.get(`${session.id}:${student.enrollmentId}`);
      if (key === undefined) return null;
      const status = statusByKey(input.config, key);
      return { code: status?.code ?? key, zeroCredit: (status?.credit ?? 0) === 0 && !status?.excludeFromTotal };
    });
    return {
      sl: index + 1,
      studentCode: student.studentCode,
      name: student.name,
      cells,
      total: summary?.denominator ?? 0,
      attended: summary?.credit ?? 0,
      percent: summary?.percent ?? null,
      remark: summary?.band?.label ?? '',
      belowThreshold: summary?.belowThreshold ?? false,
    };
  });
  return { institution: input.institution, course: input.course, columns, rows };
}

function bold(value: string): XlsxCell {
  return { value, bold: true };
}

function codeCell(code: string): string | number {
  return /^\d+$/.test(code) ? Number(code) : code;
}

/** Report rows like the Attendance Report tab: course block, then the table. */
export function reportCells(data: ReportData): XlsxCell[][] {
  const { course } = data;
  const top: XlsxCell[][] = [
    [bold(data.institution)],
    [`${course.code} - ${course.title}`],
    [`Section: ${course.section}`],
    [`Semester: ${course.semester}`],
  ];
  if (course.facultyName.trim() !== '') top.push([`Faculty: ${course.facultyName}`]);
  top.push([]);

  const header: XlsxCell[] = [
    bold('Sl'),
    bold('ID'),
    bold('Name'),
    ...data.columns.map((c) => bold(columnHeading(c))),
    bold('Total classes'),
    bold('Attended'),
    bold('Percentage'),
    bold('Remark'),
  ];
  const body = data.rows.map((row): XlsxCell[] => [
    row.sl,
    idCell(row.studentCode),
    row.name,
    ...row.cells.map((cell) => (cell === null ? null : codeCell(cell.code))),
    row.total,
    row.attended,
    row.percent,
    row.remark,
  ]);
  return [...top, header, ...body];
}

export type UploadInput = {
  institution: string;
  course: Pick<ReportCourse, 'code' | 'section' | 'semester'>;
  students: readonly ReportStudent[];
  sessions: readonly ReportSession[];
  heldSessionIds: readonly string[];
  records: readonly ARecord[];
  config: Pick<AttendanceConfig, 'statuses'>;
};

/**
 * The university's upload layout (the sheet's Extension tab). Details are in columns C1 to C5,
 * the table starts at row 9, and a missing record is 0.
 */
export function uploadCells(input: UploadInput): XlsxCell[][] {
  const held = new Set(input.heldSessionIds);
  const sessions = input.sessions.filter((s) => held.has(s.id));
  const keyOf = new Map<string, string>();
  for (const record of input.records) keyOf.set(`${record.sessionId}:${record.enrollmentId}`, record.statusKey);

  const detail = (text: string): XlsxCell[] => [null, null, text];
  const top: XlsxCell[][] = [
    detail(input.institution),
    [],
    detail(`Session:${input.course.semester.toUpperCase()}`),
    detail('Academic Degree Undergraduate'),
    detail(`Course: ${input.course.code} - ${input.course.section}`),
    [],
    [],
    [],
  ];
  const header: XlsxCell[] = ['Student Id', 'Name', ...sessions.map((s): XlsxCell => ({ date: s.date }))];
  const body = input.students.map((student): XlsxCell[] => [
    idCell(student.studentCode),
    student.name,
    ...sessions.map((session): XlsxCell => {
      const key = keyOf.get(`${session.id}:${student.enrollmentId}`);
      if (key === undefined) return 0;
      return statusByKey(input.config, key)?.exportValue ?? 0;
    }),
  ]);
  return [...top, header, ...body];
}

/** CSV has no date or bold cells: dates stay ISO text. */
export function toCsvRows(rows: readonly XlsxCell[][]): CsvCell[][] {
  return rows.map((row) =>
    row.map((cell): CsvCell => {
      if (cell !== null && typeof cell === 'object') return 'date' in cell ? cell.date : cell.value;
      return cell;
    }),
  );
}
