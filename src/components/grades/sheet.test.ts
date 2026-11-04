import { describe, expect, it } from 'vitest';
import { toCsv } from '@/lib/csv';
import { computeCourseResults, floor2 } from '@/lib/grading';
import { adj, comp, enrollment, GRADING, item } from '@/lib/grading/fixtures';
import {
  buildGradeSheet,
  buildMarksSheet,
  buildSummary,
  componentHeading,
  letterTone,
  marksCsvRows,
  marksXlsxRows,
  noBumpNote,
  sheetCsvRows,
  sheetXlsxRows,
  summaryXlsxRows,
  type SheetCourse,
  type SheetStudent,
} from './sheet';

const course: SheetCourse = {
  code: 'CSE999',
  title: 'Demo course',
  section: '1',
  semester: 'Fall 2026',
  department: 'CSE',
  facultyName: 'Dr Demo',
};

const students: SheetStudent[] = [
  { enrollmentId: 'e1', studentCode: '24300001', name: 'Ava Demo', status: 'active', specialGrade: null },
  { enrollmentId: 'e2', studentCode: '24300002', name: 'Ben Demo', status: 'active', specialGrade: 'I' },
  { enrollmentId: 'e3', studentCode: '24300003', name: 'Cy Demo', status: 'withdrawn', specialGrade: null },
  { enrollmentId: 'e4', studentCode: '24300004', name: 'Di Demo', status: 'active', specialGrade: null },
];

// Quiz 40 + Exam 60. Exam has two items of 30.
const components = [
  comp('quiz', { name: 'Quiz', weight: 40, position: 0 }),
  comp('exam', { name: 'Exam', weight: 60, position: 1 }),
];
const items = [
  item('q1', 'quiz', 20),
  item('x1', 'exam', 30),
  item('x2', 'exam', 30),
  item('xb', 'exam', 5, { kind: 'bonus' }),
];

function build(extraAdjustments = [adj('a1', 2, { enrollmentId: 'e1' })]) {
  const grades = computeCourseResults({
    enrollments: students.map((s) => enrollment(s.enrollmentId, { status: s.status, specialGrade: s.specialGrade })),
    components,
    items,
    marks: [
      { itemId: 'q1', enrollmentId: 'e1', score: 20 },
      { itemId: 'x1', enrollmentId: 'e1', score: 30 },
      { itemId: 'x2', enrollmentId: 'e1', score: 28 },
      { itemId: 'q1', enrollmentId: 'e2', score: 10 },
      { itemId: 'q1', enrollmentId: 'e3', score: 20 },
      { itemId: 'x1', enrollmentId: 'e3', score: 30 },
      { itemId: 'x2', enrollmentId: 'e3', score: 30 },
      { itemId: 'q1', enrollmentId: 'e4', score: 5 },
    ],
    adjustments: extraAdjustments,
    grading: GRADING,
    audience: 'staff',
  });
  const attendance = {
    students: {
      e1: { percent: 90, belowThreshold: false },
      e2: { percent: 60, belowThreshold: true },
      e4: { percent: 80, belowThreshold: false },
    },
    averagePercent: 76.67,
  };
  return { grades, sheet: buildGradeSheet({ students, components, grades, attendance }) };
}

describe('componentHeading', () => {
  it('shows the weight', () => {
    expect(componentHeading({ name: 'Quiz', weight: 15 })).toBe('Quiz (15)');
    expect(componentHeading({ name: 'Mid', weight: 12.5 })).toBe('Mid (12.5)');
  });
});

describe('buildGradeSheet', () => {
  it('has a column per component and a row per student in order', () => {
    const { sheet } = build();
    expect(sheet.columns.map((c) => c.heading)).toEqual(['Quiz (40)', 'Exam (60)']);
    expect(sheet.rows.map((r) => r.sl)).toEqual([1, 2, 3, 4]);
    expect(sheet.rows.map((r) => r.studentCode)).toEqual(['24300001', '24300002', '24300003', '24300004']);
  });

  it('copies the engine results', () => {
    const { grades, sheet } = build();
    const row = sheet.rows[0];
    const result = grades.results.e1;
    expect(row).toBeDefined();
    expect(result).toBeDefined();
    if (!row || !result) return;
    expect(row.total).toBe(result.total);
    expect(row.totalShown).toBe(floor2(result.total));
    expect(row.rounded).toBe(result.rounded);
    expect(row.finalLetter).toBe(result.finalLetter);
    expect(row.adjustment).toBe(2);
    expect(row.scores).toEqual(result.components.map((c) => c.score));
    expect(row.suffix).toBe(result.suffix);
    expect(row.gradePoints).toBe(result.gradePoints);
    expect(row.lettered).toBe(true);
    expect(row.attendance).toBe(90);
  });

  it('blanks suffix and points for W and I and flags attendance below the threshold', () => {
    const { sheet } = build();
    const [, special, withdrawn] = sheet.rows;
    expect(special?.finalLetter).toBe('I');
    expect(special?.lettered).toBe(false);
    expect(special?.suffix).toBeNull();
    expect(special?.gradePoints).toBeNull();
    expect(special?.belowThreshold).toBe(true);
    expect(withdrawn?.finalLetter).toBe('W');
    expect(withdrawn?.withdrawn).toBe(true);
    expect(withdrawn?.suffix).toBeNull();
    expect(withdrawn?.attendance).toBeNull();
  });

  it('averages over active students only', () => {
    const { grades, sheet } = build();
    expect(sheet.footer.activeCount).toBe(3);
    expect(sheet.footer.scores).toEqual([grades.componentStats.quiz?.avg, grades.componentStats.exam?.avg]);
    expect(sheet.footer.total).toBe(grades.totalStats.avg);
    const activeRounded = ['e1', 'e2', 'e4'].map((id) => grades.results[id]?.rounded ?? 0);
    const expected = Math.round((activeRounded.reduce((a, b) => a + b, 0) / 3) * 1e6) / 1e6;
    expect(sheet.footer.rounded).toBe(expected);
    expect(sheet.footer.attendance).toBe(76.67);
  });

  it('keeps component adjustments inside the score, not in the adjustments column', () => {
    const { sheet } = build([adj('a2', 3, { enrollmentId: 'e1', componentId: 'quiz' })]);
    expect(sheet.rows[0]?.adjustment).toBe(0);
    expect(sheet.rows[0]?.scores[0]).toBe(40);
  });
});

describe('noBumpNote', () => {
  it('describes the default rule', () => {
    expect(noBumpNote(GRADING)).toBe('Totals in [96.5, 97) are not rounded up to A+.');
  });
  it('is null when rounding is off or nothing is protected', () => {
    expect(noBumpNote({ ...GRADING, roundTotal: false })).toBeNull();
    expect(noBumpNote({ ...GRADING, noBumpThresholds: [] })).toBeNull();
  });
  it('lists several thresholds in order', () => {
    expect(noBumpNote({ ...GRADING, noBumpThresholds: [90, 97] })).toBe(
      'Totals in [89.5, 90) are not rounded up to A. Totals in [96.5, 97) are not rounded up to A+.',
    );
  });
});

describe('buildSummary', () => {
  it('counts letters, P, I, W and the total', () => {
    const { grades } = build();
    const summary = buildSummary(grades);
    expect(summary.letters.map((r) => r.label)).toEqual(GRADING.scale.map((r) => r.letter));
    expect(summary.special).toEqual([
      { label: 'P', count: 0, percent: null },
      { label: 'I', count: 1, percent: null },
      { label: 'W', count: 1, percent: null },
    ]);
    expect(summary.graded).toBe(2);
    expect(summary.total).toBe(4);
    expect(summary.letters.reduce((sum, r) => sum + r.count, 0)).toBe(2);
    expect(summary.highest).toBe(floor2(grades.totalStats.max ?? 0));
    expect(summary.lowest).toBe(floor2(grades.totalStats.min ?? 0));
    expect(summary.average).toBe(grades.totalStats.avg);
  });

  it('has no extremes without active students', () => {
    const grades = computeCourseResults({
      enrollments: [],
      components,
      items,
      marks: [],
      adjustments: [],
      grading: GRADING,
      audience: 'staff',
    });
    const summary = buildSummary(grades);
    expect(summary.total).toBe(0);
    expect(summary.highest).toBeNull();
    expect(summary.lowest).toBeNull();
    expect(summary.average).toBeNull();
  });
});

describe('letterTone', () => {
  it('groups letters', () => {
    expect(letterTone('A-')).toBe('accent');
    expect(letterTone('B+')).toBe('primary');
    expect(letterTone('D')).toBe('warning');
    expect(letterTone('F')).toBe('danger');
  });
});

describe('grade sheet exports', () => {
  it('writes t with its decimals and blanks suffix and points for special grades', () => {
    const { grades, sheet } = build();
    const rows = sheetCsvRows(sheet);
    expect(rows[0]).toEqual([
      'Sl',
      'ID',
      'Name',
      'Quiz (40)',
      'Exam (60)',
      'Adjustments',
      'Total',
      'Rounded',
      'Grade',
      'Suffix',
      'Grade points',
    ]);
    expect(rows).toHaveLength(5);
    const first = rows[1];
    expect(first?.[0]).toBe(1);
    expect(first?.[1]).toBe('24300001');
    expect(first?.[6]).toBe(grades.results.e1?.total);
    expect(first?.[8]).toBe(grades.results.e1?.finalLetter);
    expect(rows[2]?.slice(8)).toEqual(['I', null, null]);
    expect(rows[3]?.slice(8)).toEqual(['W', null, null]);
    expect(toCsv(rows, { bom: true }).startsWith('﻿Sl,ID,Name')).toBe(true);
  });

  it('adds the course block and bold headings to the XLSX rows', () => {
    const { sheet } = build();
    const rows = sheetXlsxRows(sheet, 'Demo University', course);
    expect(rows[0]).toEqual([{ value: 'Demo University', bold: true }]);
    expect(rows[1]).toEqual([{ value: 'Final Grade Sheet', bold: true }]);
    expect(rows.slice(2, 8).map((r) => r[0])).toEqual([
      'Semester: Fall 2026',
      'Department: CSE',
      'Course no: CSE999',
      'Course title: Demo course',
      'Section: 1',
      'Faculty: Dr Demo',
    ]);
    const header = rows[9];
    expect(header?.[0]).toEqual({ value: 'Sl', bold: true });
    expect(header?.[3]).toEqual({ value: 'Quiz (40)', bold: true });
    expect(rows[10]?.[1]).toBe(24300001);
  });

  it('builds the summary sheet rows', () => {
    const { grades } = build();
    const rows = summaryXlsxRows(buildSummary(grades), 'Demo University', course);
    expect(rows[1]).toEqual([{ value: 'Summary of Results', bold: true }]);
    const header = rows[9];
    expect(header).toEqual([
      { value: 'Grade', bold: true },
      { value: 'Students', bold: true },
      { value: '% of graded', bold: true },
    ]);
    const last = rows[rows.length - 1];
    expect(last?.[0]).toEqual({ value: 'Total', bold: true });
    expect(last?.[1]).toEqual({ value: 4, bold: true });
  });
});

describe('buildMarksSheet', () => {
  const { grades } = build();
  const componentScores = Object.fromEntries(
    students.map((s) => [s.enrollmentId, grades.results[s.enrollmentId]?.components[1]?.score ?? 0]),
  );
  const sheet = buildMarksSheet({
    component: { id: 'exam', name: 'Exam', weight: 60 },
    items: items.filter((i) => i.componentId === 'exam'),
    students,
    marks: [
      { itemId: 'x1', enrollmentId: 'e1', score: 30 },
      { itemId: 'x2', enrollmentId: 'e1', score: 28 },
      { itemId: 'x1', enrollmentId: 'e3', score: 30 },
    ],
    componentScores,
  });

  it('has the item maxima in the headings and skips withdrawn students', () => {
    expect(sheet.columns.map((c) => c.heading)).toEqual(['x1 (30)', 'x2 (30)', 'xb (5, bonus)']);
    expect(sheet.scoreHeading).toBe('Exam score (60)');
    expect(sheet.rows.map((r) => r.studentCode)).toEqual(['24300001', '24300002', '24300004']);
    expect(sheet.rows.map((r) => r.sl)).toEqual([1, 2, 3]);
  });

  it('leaves blank marks null and uses the engine component score', () => {
    expect(sheet.rows[0]?.cells).toEqual([30, 28, null]);
    expect(sheet.rows[1]?.cells).toEqual([null, null, null]);
    expect(sheet.rows[0]?.score).toBe(grades.results.e1?.components[1]?.score);
  });

  it('exports CSV and XLSX rows', () => {
    const csv = marksCsvRows(sheet);
    expect(csv[0]).toEqual(['Sl', 'ID', 'Name', 'x1 (30)', 'x2 (30)', 'xb (5, bonus)', 'Exam score (60)']);
    expect(csv[1]?.slice(0, 3)).toEqual([1, '24300001', 'Ava Demo']);
    const xlsx = marksXlsxRows(sheet, 'Demo University', course);
    expect(xlsx[1]).toEqual([{ value: 'Exam marks', bold: true }]);
    expect(xlsx[10]?.[1]).toBe(24300001);
  });
});
