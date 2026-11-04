// Client-safe: turns engine output into the rows the grade sheet, the print views and the exports show.
// Nothing here computes a grade. Totals, letters and statistics all come from @/lib/grading.
import type { CsvCell } from '@/lib/csv';
import { fmt } from '@/lib/format';
import {
  clean,
  floor2,
  letterFor,
  type CourseResults,
  type GComponent,
  type GMark,
  type GradingConfig,
  type Suffix,
} from '@/lib/grading';
import type { XlsxCell } from '@/lib/xlsx/write';

export type SheetCourse = {
  code: string;
  title: string;
  section: string;
  semester: string;
  department: string;
  facultyName: string;
};

export type SheetStudent = {
  enrollmentId: string;
  studentCode: string;
  name: string;
  status: 'active' | 'withdrawn';
  specialGrade: 'I' | 'P' | null;
};

/** The part of the attendance result the sheet needs. */
export type SheetAttendance = {
  students: Readonly<Record<string, { percent: number | null; belowThreshold: boolean } | undefined>>;
  averagePercent: number | null;
};

export type SheetColumn = { id: string; name: string; weight: number; heading: string };

export type SheetRow = {
  enrollmentId: string;
  /** Position in the roster, starting at 1. */
  sl: number;
  studentCode: string;
  name: string;
  withdrawn: boolean;
  specialGrade: 'I' | 'P' | null;
  /** One score per column, in column order. */
  scores: number[];
  /** Total-level adjustments only. Component adjustments are inside the scores. */
  adjustment: number;
  /** t: the unrounded total. */
  total: number;
  /** floor2(t): what screens and prints show. */
  totalShown: number;
  rounded: number;
  finalLetter: string;
  /** False for W, I and P, which replace the computed letter. */
  lettered: boolean;
  suffix: Suffix | null;
  gradePoints: number | null;
  attendance: number | null;
  belowThreshold: boolean;
};

export type SheetFooter = {
  /** Class averages over active students, one per column. */
  scores: Array<number | null>;
  adjustment: number | null;
  total: number | null;
  rounded: number | null;
  attendance: number | null;
  activeCount: number;
};

export type GradeSheet = { columns: SheetColumn[]; rows: SheetRow[]; footer: SheetFooter };

export type GradeSheetInput = {
  /** In roster order. */
  students: readonly SheetStudent[];
  components: readonly GComponent[];
  grades: Pick<CourseResults, 'results' | 'componentStats' | 'totalStats'>;
  attendance: SheetAttendance;
};

/** 'Quiz (15)': the component name with its weight. */
export function componentHeading(component: Pick<GComponent, 'name' | 'weight'>): string {
  return `${component.name} (${fmt(component.weight)})`;
}

function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return clean(values.reduce((sum, value) => sum + value, 0) / values.length);
}

export function buildGradeSheet(input: GradeSheetInput): GradeSheet {
  const columns: SheetColumn[] = input.components.map((component) => ({
    id: component.id,
    name: component.name,
    weight: component.weight,
    heading: componentHeading(component),
  }));

  const rows: SheetRow[] = [];
  input.students.forEach((student, index) => {
    const result = input.grades.results[student.enrollmentId];
    if (!result) return;
    const attendance = input.attendance.students[student.enrollmentId];
    const scoreOf = (componentId: string) => result.components.find((c) => c.componentId === componentId)?.score ?? 0;
    const lettered = result.finalLetter === result.letter;
    rows.push({
      enrollmentId: student.enrollmentId,
      sl: index + 1,
      studentCode: student.studentCode,
      name: student.name,
      withdrawn: student.status === 'withdrawn',
      specialGrade: student.specialGrade,
      scores: columns.map((column) => scoreOf(column.id)),
      adjustment: result.totalAdjustment,
      total: result.total,
      totalShown: floor2(result.total),
      rounded: result.rounded,
      finalLetter: result.finalLetter,
      lettered,
      suffix: lettered ? result.suffix : null,
      gradePoints: lettered ? result.gradePoints : null,
      attendance: attendance?.percent ?? null,
      belowThreshold: attendance?.belowThreshold ?? false,
    });
  });

  const active = rows.filter((row) => !row.withdrawn);
  const footer: SheetFooter = {
    scores: columns.map((column) => input.grades.componentStats[column.id]?.avg ?? null),
    adjustment: mean(active.map((row) => row.adjustment)),
    total: input.grades.totalStats.avg,
    rounded: mean(active.map((row) => row.rounded)),
    attendance: input.attendance.averagePercent,
    activeCount: active.length,
  };
  return { columns, rows, footer };
}

/** 'Totals in [96.5, 97) are not rounded up to A+.' Null when rounding is off or nothing is protected. */
export function noBumpNote(grading: GradingConfig): string | null {
  if (!grading.roundTotal || grading.noBumpThresholds.length === 0) return null;
  const thresholds = [...new Set(grading.noBumpThresholds)].sort((a, b) => a - b);
  return thresholds
    .map((th) => `Totals in [${fmt(th - 0.5)}, ${fmt(th)}) are not rounded up to ${letterFor(th, grading.scale)}.`)
    .join(' ');
}

// ---- Summary ----

export type SummaryRow = { label: string; count: number; percent: number | null };

export type SummaryData = {
  /** One row per scale letter, best first. percent is of students with a letter. */
  letters: SummaryRow[];
  /** P, I and W. No percentages. */
  special: SummaryRow[];
  /** Students with a letter. */
  graded: number;
  /** Every student in the course: letters plus P, I and W. */
  total: number;
  average: number | null;
  /** floor2 of the highest and lowest total among active students. */
  highest: number | null;
  lowest: number | null;
};

export function buildSummary(
  grades: Pick<CourseResults, 'distribution' | 'specialCounts' | 'withLetterCount' | 'totalStats'>,
): SummaryData {
  const { specialCounts, totalStats } = grades;
  return {
    letters: grades.distribution.map((row) => ({ label: row.letter, count: row.count, percent: row.percent })),
    special: [
      { label: 'P', count: specialCounts.P, percent: null },
      { label: 'I', count: specialCounts.I, percent: null },
      { label: 'W', count: specialCounts.W, percent: null },
    ],
    graded: grades.withLetterCount,
    total: grades.withLetterCount + specialCounts.P + specialCounts.I + specialCounts.W,
    average: totalStats.avg,
    highest: totalStats.max === null ? null : floor2(totalStats.max),
    lowest: totalStats.min === null ? null : floor2(totalStats.min),
  };
}

/** Tone for a letter in the distribution chart. */
export function letterTone(letter: string): 'accent' | 'primary' | 'warning' | 'danger' | 'neutral' {
  const first = letter.charAt(0).toUpperCase();
  if (first === 'A') return 'accent';
  if (first === 'B') return 'primary';
  if (first === 'C' || first === 'D') return 'warning';
  if (first === 'F') return 'danger';
  return 'neutral';
}

// ---- Marks of one component ----

export type MarksSheetInput = {
  component: Pick<GComponent, 'id' | 'name' | 'weight'>;
  items: ReadonlyArray<{ id: string; name: string; maxMarks: number; kind: 'regular' | 'bonus' }>;
  /** Roster order. Withdrawn students are left out. */
  students: readonly SheetStudent[];
  marks: readonly GMark[];
  /** Component score per enrollment id, from the engine. */
  componentScores: Readonly<Record<string, number | undefined>>;
};

export type MarksColumn = { id: string; heading: string; maxMarks: number; bonus: boolean };
export type MarksRow = {
  sl: number;
  studentCode: string;
  name: string;
  /** One mark per column, null when blank. */
  cells: Array<number | null>;
  score: number | null;
};
export type MarksSheet = {
  componentName: string;
  weight: number;
  scoreHeading: string;
  columns: MarksColumn[];
  rows: MarksRow[];
};

export function buildMarksSheet(input: MarksSheetInput): MarksSheet {
  const columns: MarksColumn[] = input.items.map((item) => ({
    id: item.id,
    heading: item.kind === 'bonus' ? `${item.name} (${fmt(item.maxMarks)}, bonus)` : `${item.name} (${fmt(item.maxMarks)})`,
    maxMarks: item.maxMarks,
    bonus: item.kind === 'bonus',
  }));
  const scoreOf = new Map<string, number>();
  for (const mark of input.marks) scoreOf.set(`${mark.itemId}|${mark.enrollmentId}`, mark.score);

  const rows = input.students
    .filter((student) => student.status === 'active')
    .map((student, index): MarksRow => ({
      sl: index + 1,
      studentCode: student.studentCode,
      name: student.name,
      cells: columns.map((column) => scoreOf.get(`${column.id}|${student.enrollmentId}`) ?? null),
      score: input.componentScores[student.enrollmentId] ?? null,
    }));
  return {
    componentName: input.component.name,
    weight: input.component.weight,
    scoreHeading: `${input.component.name} score (${fmt(input.component.weight)})`,
    columns,
    rows,
  };
}

// ---- Exports ----

/** Numeric IDs go to spreadsheets as numbers so they are not flagged as text. */
function idCell(code: string): string | number {
  return /^\d{1,15}$/.test(code) ? Number(code) : code;
}

function bold(value: string): XlsxCell {
  return { value, bold: true };
}

// Suffix and grade points are blank for W, I and P.
const SHEET_FIXED_HEADINGS = ['Adjustments', 'Total', 'Rounded', 'Grade', 'Suffix', 'Grade points'] as const;

export function sheetCsvRows(sheet: GradeSheet): CsvCell[][] {
  const header: CsvCell[] = ['Sl', 'ID', 'Name', ...sheet.columns.map((c) => c.heading), ...SHEET_FIXED_HEADINGS];
  const body = sheet.rows.map((row): CsvCell[] => [
    row.sl,
    row.studentCode,
    row.name,
    ...row.scores,
    row.adjustment,
    row.total,
    row.rounded,
    row.finalLetter,
    row.suffix,
    row.gradePoints,
  ]);
  return [header, ...body];
}

/** Course block at the top of the sheets and the print views: institution, title, then the details. */
export function courseHeaderRows(title: string, institution: string, course: SheetCourse): XlsxCell[][] {
  return [
    [bold(institution)],
    [bold(title)],
    [`Semester: ${course.semester}`],
    [`Department: ${course.department}`],
    [`Course no: ${course.code}`],
    [`Course title: ${course.title}`],
    [`Section: ${course.section}`],
    [`Faculty: ${course.facultyName}`],
    [],
  ];
}

export function sheetXlsxRows(sheet: GradeSheet, institution: string, course: SheetCourse): XlsxCell[][] {
  const header: XlsxCell[] = [
    bold('Sl'),
    bold('ID'),
    bold('Name'),
    ...sheet.columns.map((c) => bold(c.heading)),
    ...SHEET_FIXED_HEADINGS.map((heading) => bold(heading)),
  ];
  const body = sheet.rows.map((row): XlsxCell[] => [
    row.sl,
    idCell(row.studentCode),
    row.name,
    ...row.scores,
    row.adjustment,
    row.total,
    row.rounded,
    row.finalLetter,
    row.suffix,
    row.gradePoints,
  ]);
  return [...courseHeaderRows('Final Grade Sheet', institution, course), header, ...body];
}

export function summaryXlsxRows(summary: SummaryData, institution: string, course: SheetCourse): XlsxCell[][] {
  const header: XlsxCell[] = [bold('Grade'), bold('Students'), bold('% of graded')];
  const body: XlsxCell[][] = [
    ...summary.letters.map((row): XlsxCell[] => [row.label, row.count, row.percent]),
    ...summary.special.map((row): XlsxCell[] => [row.label, row.count, null]),
    [bold('Total'), { value: summary.total, bold: true }, null],
  ];
  return [...courseHeaderRows('Summary of Results', institution, course), header, ...body];
}

export function marksCsvRows(sheet: MarksSheet): CsvCell[][] {
  const header: CsvCell[] = ['Sl', 'ID', 'Name', ...sheet.columns.map((c) => c.heading), sheet.scoreHeading];
  const body = sheet.rows.map((row): CsvCell[] => [row.sl, row.studentCode, row.name, ...row.cells, row.score]);
  return [header, ...body];
}

export function marksXlsxRows(sheet: MarksSheet, institution: string, course: SheetCourse): XlsxCell[][] {
  const header: XlsxCell[] = [
    bold('Sl'),
    bold('ID'),
    bold('Name'),
    ...sheet.columns.map((c) => bold(c.heading)),
    bold(sheet.scoreHeading),
  ];
  const body = sheet.rows.map((row): XlsxCell[] => [row.sl, idCell(row.studentCode), row.name, ...row.cells, row.score]);
  return [...courseHeaderRows(`${sheet.componentName} marks`, institution, course), header, ...body];
}
