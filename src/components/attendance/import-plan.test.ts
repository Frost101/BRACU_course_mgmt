import { describe, expect, it } from 'vitest';
import {
  findTargetSession,
  headerLabel,
  parseHeaderDate,
  planImport,
  semesterYearOf,
  summarizeList,
  tallyCells,
  type ImportPlan,
} from './import-plan';

const statuses = [
  { key: 'P', code: '1' },
  { key: 'A', code: '0' },
  { key: 'L', code: 'L' },
  { key: 'S', code: 'S' },
];
const students = [
  { enrollmentId: 'e1', code: '24100001' },
  { enrollmentId: 'e2', code: '24100002' },
  { enrollmentId: 'e3', code: '24100003' },
];
const input = { students, statuses, semesterYear: 2026 };

function plan(text: string, overrides: Partial<typeof input> = {}): ImportPlan {
  const result = planImport(text, { ...input, ...overrides });
  if (!result.ok) throw new Error(result.error);
  return result.plan;
}

function error(text: string): string {
  const result = planImport(text, input);
  if (result.ok) throw new Error('expected an error');
  return result.error;
}

const tsv = (...rows: string[][]) => rows.map((row) => row.join('\t')).join('\n');

describe('parseHeaderDate', () => {
  const date = (text: string, year = 2026) => parseHeaderDate(text, year).date;

  it('reads day first with slashes, dots and dashes', () => {
    expect(date('(04/10)')).toBe('2026-10-04');
    expect(date('04/10')).toBe('2026-10-04');
    expect(date('4.10')).toBe('2026-10-04');
    expect(date('04-10')).toBe('2026-10-04');
  });

  it('reads two and four digit years', () => {
    expect(date('04/10/26', 2020)).toBe('2026-10-04');
    expect(date('04/10/2025', 2020)).toBe('2025-10-04');
    expect(parseHeaderDate('04/10/2025', 2020).hasYear).toBe(true);
    expect(parseHeaderDate('04/10', 2020).hasYear).toBe(false);
  });

  it('reads ISO dates', () => {
    expect(date('2026-10-04')).toBe('2026-10-04');
    expect(date('Lec-3 (2026-1-5)')).toBe('2026-01-05');
  });

  it('reads month names', () => {
    expect(date('4 Oct')).toBe('2026-10-04');
    expect(date('Oct 4')).toBe('2026-10-04');
    expect(date('04-Oct-2026', 2020)).toBe('2026-10-04');
    expect(date('October 4, 2025', 2020)).toBe('2025-10-04');
    expect(date('Lec-2 (4th Nov)')).toBe('2026-11-04');
  });

  it('treats impossible dates as no date but still sees a date was written', () => {
    expect(parseHeaderDate('(31/02)', 2026)).toMatchObject({ found: true, date: null });
    expect(parseHeaderDate('(32/01)', 2026)).toMatchObject({ found: true, date: null });
    expect(parseHeaderDate('(29/02)', 2027).date).toBeNull();
    expect(parseHeaderDate('(29/02)', 2028).date).toBe('2028-02-29');
  });

  it('does not read the number in a label as a date', () => {
    expect(parseHeaderDate('Lec-1', 2026).found).toBe(false);
    expect(parseHeaderDate('Lec-12', 2026).found).toBe(false);
    expect(parseHeaderDate('Total Classes', 2026).found).toBe(false);
  });
});

describe('headerLabel', () => {
  it('uses the first line without the date', () => {
    expect(headerLabel('Lec-1\n(04/10)')).toBe('Lec-1');
    expect(headerLabel('Lec-1 (04/10)')).toBe('Lec-1');
    expect(headerLabel('Lec-1\r\n04/10')).toBe('Lec-1');
    expect(headerLabel('Lec-3 - 4 Oct')).toBe('Lec-3');
  });

  it('is empty when only a date is left', () => {
    expect(headerLabel('(04/10)')).toBe('');
    expect(headerLabel('04/10\nLec-1')).toBe('');
  });
});

describe('small helpers', () => {
  it('reads the semester year', () => {
    expect(semesterYearOf('Fall 2026')).toBe(2026);
    expect(semesterYearOf('Spring')).toBeNull();
    expect(semesterYearOf('Summer 20267')).toBeNull();
  });

  it('summarizes long lists', () => {
    expect(summarizeList(['a', 'b'])).toBe('a, b');
    expect(summarizeList(['1', '2', '3', '4', '5', '6', '7', '8'])).toBe('1, 2, 3, 4, 5, 6 and 2 more');
  });
});

describe('planImport: realistic block', () => {
  // Copied from Google Sheets: tabs, quoted multi-line headers, summary columns and a totals row.
  const block = [
    ['Sl', 'ID', 'Name', '"Lec-1\n(04/10)"', '"Lec-2\n(06/10)"', '"Lec-3\n(11/10)"', '"Lec-4"', 'Total Classes', 'Attended', '%', 'Remarks'].join('\t'),
    ['1', '24100001', 'Fake One', '1', '1', 'L', '', '3', '3', '100', ''].join('\t'),
    ['2', '24100002', 'Fake Two', '0', '1', 's', '', '3', '1', '33', 'Low'].join('\t'),
    ['3', '24100003', 'Fake Three', '1', '', '0', '', '3', '1', '33', ''].join('\t'),
    ['4', '24109999', 'Not Enrolled', '1', '1', '1', '', '3', '3', '100', ''].join('\t'),
    ['', '', 'Total', '3', '2', '3', '', '', '', '', ''].join('\t'),
  ].join('\n');

  it('finds the three classes with marks and skips the empty one', () => {
    const result = plan(block);
    expect(result.columns.map((c) => [c.label, c.date, c.cells.length])).toEqual([
      ['Lec-1', '2026-10-04', 3],
      ['Lec-2', '2026-10-06', 2],
      ['Lec-3', '2026-10-11', 3],
    ]);
    expect(result.columns[0]?.header).toBe('Lec-1 (04/10)');
    expect(result.skippedEmpty).toEqual(['Lec-4']);
    expect(result.matchedStudents).toBe(3);
    expect(result.unmatchedIds).toEqual(['24109999']);
    expect(result.duplicateIds).toEqual([]);
    expect(result.unknownCodes).toEqual([]);
  });

  it('maps codes to status keys ignoring case and leaves blanks without a record', () => {
    const result = plan(block);
    const lec3 = result.columns[2];
    expect(lec3?.cells).toEqual([
      { enrollmentId: 'e1', statusKey: 'L' },
      { enrollmentId: 'e2', statusKey: 'S' },
      { enrollmentId: 'e3', statusKey: 'A' },
    ]);
    expect(result.columns[1]?.cells.map((c) => c.enrollmentId)).toEqual(['e1', 'e2']);
  });

  it('works with commas and CRLF line endings', () => {
    const csv = 'ID,Name,Lec-1 (04/10)\r\n24100001,Fake One,1\r\n24100002,Fake Two,0\r\n';
    const result = plan(csv);
    expect(result.columns).toHaveLength(1);
    expect(result.columns[0]?.cells).toHaveLength(2);
  });
});

describe('planImport: ID column', () => {
  it('uses a header named ID or Student ID', () => {
    expect(plan(tsv(['Name', 'Student ID', 'Lec-1 (04/10)'], ['A', '24100001', '1'])).matchedStudents).toBe(1);
    expect(plan(tsv(['Name', 'id', 'Lec-1 (04/10)'], ['A', '24100001', '1'])).matchedStudents).toBe(1);
  });

  it('falls back to the column whose values look like student codes', () => {
    const result = plan(tsv(['No', 'Roll', 'Lec-1 (04/10)'], ['1', '24100001', '1'], ['2', '24100002', '0']));
    expect(result.matchedStudents).toBe(2);
  });

  it('reports an error when there is no ID column', () => {
    expect(error(tsv(['Name', 'Lec-1 (04/10)'], ['A', '1'], ['B', '0']))).toMatch(/No student ID column/);
  });

  it('reports an error for an empty or header-only paste', () => {
    expect(error('')).toMatch(/header row/);
    expect(error('ID\tName\tLec-1')).toMatch(/header row/);
  });

  it('reports an error when no ID matches the course', () => {
    expect(error(tsv(['ID', 'Lec-1 (04/10)'], ['24109998', '1']))).toMatch(/No student ID in the sheet matches/);
  });
});

describe('planImport: class columns', () => {
  it('accepts label-only headers and headers with no label at all when the values are codes', () => {
    const result = plan(tsv(['ID', 'L12', 'Class 3', '', 'Notes'], ['24100001', '1', '0', 'L', 'hello'], ['24100002', '0', '1', '1', 'x']));
    expect(result.columns.map((c) => c.label)).toEqual(['L12', 'Class 3', 'Lec-3']);
    expect(result.columns.every((c) => c.date === null)).toBe(true);
  });

  it('skips columns by header name even when the values are codes', () => {
    const result = plan(
      tsv(['Sl', 'ID', 'Name', 'Email', 'Total', 'Attended', '%', 'Percent', 'Remarks', 'Marks', 'Lec-1 (04/10)'], ['1', '24100001', 'A', 'a@example.edu', '1', '1', '1', '1', '1', '1', '1']),
    );
    expect(result.columns.map((c) => c.label)).toEqual(['Lec-1']);
  });

  it('lists a class column with no marks as skipped', () => {
    const result = plan(tsv(['ID', 'Lec-1 (04/10)', 'Lec-2 (06/10)'], ['24100001', '1', ''], ['24100002', '0', '']));
    expect(result.columns).toHaveLength(1);
    expect(result.skippedEmpty).toEqual(['Lec-2']);
  });

  it('errors when every class column is empty', () => {
    expect(error(tsv(['ID', 'Lec-1 (04/10)'], ['24100001', '']))).toMatch(/no marks/);
  });

  it('errors when there is no class column', () => {
    expect(error(tsv(['ID', 'Name'], ['24100001', 'A']))).toMatch(/No class columns/);
  });

  it('uses Lec-N by column order when the header has only a date, and truncates long labels', () => {
    const long = 'Lecture 12 '.padEnd(60, 'x');
    const result = plan(tsv(['ID', '(04/10)', long], ['24100001', '1', '1']));
    expect(result.columns[0]?.label).toBe('Lec-1');
    expect(result.columns[1]?.label.length).toBe(40);
  });

  it('honours configured codes', () => {
    const result = plan(tsv(['ID', 'Lec-1 (04/10)'], ['24100001', 'p'], ['24100002', 'x']), {
      statuses: [
        { key: 'P', code: 'P' },
        { key: 'A', code: 'X' },
      ],
    });
    expect(result.columns[0]?.cells).toEqual([
      { enrollmentId: 'e1', statusKey: 'P' },
      { enrollmentId: 'e2', statusKey: 'A' },
    ]);
  });
});

describe('planImport: unknown codes', () => {
  it('collects them per column and overall', () => {
    const result = plan(
      tsv(['ID', 'Lec-1 (04/10)', 'Lec-2 (06/10)'], ['24100001', 'Y', '1'], ['24100002', 'N', 'Y'], ['24100003', '1', '?']),
    );
    expect(result.unknownCodes).toEqual(['Y', 'N', '?']);
    expect(result.columns[0]?.unknownCodes).toEqual(['Y', 'N']);
    expect(result.columns[1]?.unknownCodes).toEqual(['Y', '?']);
    expect(result.columns[0]?.cells).toEqual([{ enrollmentId: 'e3', statusKey: 'P' }]);
  });

  it('ignores unknown values in non-class columns and in rows that are not in the course', () => {
    const result = plan(tsv(['ID', 'Section', 'Lec-1 (04/10)'], ['24100001', 'A', '1'], ['24109999', 'B', 'Y']));
    expect(result.unknownCodes).toEqual([]);
    expect(result.columns).toHaveLength(1);
  });
});

describe('planImport: rows', () => {
  it('lists IDs that are not in the course and ignores totals rows', () => {
    const result = plan(
      tsv(['ID', 'Lec-1 (04/10)'], ['24100001', '1'], ['24109999', '1'], ['24109999', '0'], ['24108888', '1'], ['Total', '3'], ['', '5']),
    );
    expect(result.unmatchedIds).toEqual(['24109999', '24108888']);
    expect(result.matchedStudents).toBe(1);
  });

  it('lets the last row win for a duplicate ID and lists it', () => {
    const result = plan(tsv(['ID', 'Lec-1 (04/10)'], ['24100001', '1'], ['24100002', '1'], ['24100001', '0']));
    expect(result.duplicateIds).toEqual(['24100001']);
    expect(result.columns[0]?.cells).toContainEqual({ enrollmentId: 'e1', statusKey: 'A' });
    expect(result.columns[0]?.cells.filter((c) => c.enrollmentId === 'e1')).toHaveLength(1);
  });

  it('trims IDs and ignores blank rows', () => {
    const result = plan(`ID\tLec-1 (04/10)\n\n 24100001 \t1\n   \t  \n24100002\t0\n\n`);
    expect(result.matchedStudents).toBe(2);
  });

  it('treats short rows as blank cells', () => {
    const result = plan('ID\tLec-1 (04/10)\tLec-2 (06/10)\n24100001\t1\n24100002\t1\t0');
    expect(result.columns[0]?.cells).toHaveLength(2);
    expect(result.columns[1]?.cells).toEqual([{ enrollmentId: 'e2', statusKey: 'A' }]);
  });
});

describe('planImport: header dates', () => {
  const header = (...cols: string[]) => tsv(['ID', ...cols], ['24100001', ...cols.map(() => '1')]);

  it('uses the semester year', () => {
    const result = plan(header('Lec-1 (04/10)'), { semesterYear: 2027 });
    expect(result.columns[0]?.date).toBe('2027-10-04');
  });

  it('moves months before the first dated column into the next year', () => {
    const result = plan(header('Lec-1 (20/11)', 'Lec-2 (04/12)', 'Lec-3 (08/01)', 'Lec-4 (15/01)'));
    expect(result.columns.map((c) => c.date)).toEqual(['2026-11-20', '2026-12-04', '2027-01-08', '2027-01-15']);
  });

  it('does not move dates that carry their own year', () => {
    const result = plan(header('Lec-1 (20/11/2026)', 'Lec-2 (08/01/2027)'));
    expect(result.columns.map((c) => c.date)).toEqual(['2026-11-20', '2027-01-08']);
  });

  it('gives a column with an impossible date no date and keeps its label', () => {
    const result = plan(header('Lec-1 (31/02)', 'Lec-2 (06/10)'));
    expect(result.columns[0]).toMatchObject({ label: 'Lec-1', date: null });
    expect(result.columns[1]?.date).toBe('2026-10-06');
  });

  it('does not let a column without a date set the first month', () => {
    const result = plan(header('Lec-1', 'Lec-2 (06/10)', 'Lec-3 (03/01)'));
    expect(result.columns.map((c) => c.date)).toEqual([null, '2026-10-06', '2027-01-03']);
  });
});

describe('findTargetSession', () => {
  const sessions = [
    { id: 'a', date: '2026-10-04', label: 'Lec-1' },
    { id: 'b', date: '2026-10-04', label: 'Lec-2' },
    { id: 'c', date: '2026-10-06', label: 'Lec-3' },
  ];

  it('returns nothing when no class is on the date', () => {
    expect(findTargetSession(sessions, '2026-10-05', 'Lec-1')).toBeNull();
  });

  it('prefers the class with the same label, else the first that day', () => {
    expect(findTargetSession(sessions, '2026-10-04', 'lec-2')?.id).toBe('b');
    expect(findTargetSession(sessions, '2026-10-04', 'Lab')?.id).toBe('a');
    expect(findTargetSession(sessions, '2026-10-06', 'Lec-9')?.id).toBe('c');
  });
});

describe('tallyCells', () => {
  it('counts new, same and different marks', () => {
    const existing = new Map([
      ['s1:e1', 'P'],
      ['s1:e2', 'A'],
    ]);
    const cells = [
      { enrollmentId: 'e1', statusKey: 'P' },
      { enrollmentId: 'e2', statusKey: 'P' },
      { enrollmentId: 'e3', statusKey: 'P' },
    ];
    expect(tallyCells(cells, 's1', existing)).toEqual({ fresh: 1, same: 1, different: 1 });
    expect(tallyCells(cells, null, existing)).toEqual({ fresh: 3, same: 0, different: 0 });
  });
});
