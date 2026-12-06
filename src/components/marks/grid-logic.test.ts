import { describe, expect, it } from 'vitest';
import {
  analyzeIdMarks,
  cellKey,
  columnAverages,
  countByBand,
  defaultBonusValues,
  interpretCell,
  isNavKey,
  missingCount,
  moveCell,
  parseIdMarksText,
  parsePastedBlock,
  planPaste,
  splitCellKey,
  type IdStudent,
} from './grid-logic';

describe('cell keys', () => {
  it('round trips', () => {
    expect(splitCellKey(cellKey('item1', 'enr1'))).toEqual({ itemId: 'item1', enrollmentId: 'enr1' });
  });
  it('rejects malformed keys', () => {
    expect(splitCellKey('nope')).toBeNull();
    expect(splitCellKey('a|b|c')).toBeNull();
    expect(splitCellKey('|b')).toBeNull();
  });
});

describe('interpretCell', () => {
  it('parses plain marks and blanks', () => {
    expect(interpretCell('12.5', 20)).toEqual({ ok: true, value: 12.5 });
    expect(interpretCell('  ', 20)).toEqual({ ok: true, value: null });
  });
  it('accepts a trailing dot while typing', () => {
    expect(interpretCell('12.', 20)).toEqual({ ok: true, value: 12 });
  });
  it('reports errors', () => {
    expect(interpretCell('21', 20)).toEqual({ ok: false, error: 'The maximum is 20.' });
    expect(interpretCell('-1', 20).ok).toBe(false);
    expect(interpretCell('abc', 20).ok).toBe(false);
    expect(interpretCell('1.234', 20).ok).toBe(false);
  });
});

describe('moveCell', () => {
  const dims = { rows: 3, cols: 2 };
  it('moves down on Enter and ArrowDown, up on Shift+Enter and ArrowUp', () => {
    expect(moveCell({ row: 0, col: 1 }, 'Enter', dims)).toEqual({ row: 1, col: 1 });
    expect(moveCell({ row: 0, col: 1 }, 'ArrowDown', dims)).toEqual({ row: 1, col: 1 });
    expect(moveCell({ row: 2, col: 0 }, 'Enter', dims, true)).toEqual({ row: 1, col: 0 });
    expect(moveCell({ row: 2, col: 0 }, 'ArrowUp', dims)).toEqual({ row: 1, col: 0 });
  });
  it('moves across columns', () => {
    expect(moveCell({ row: 1, col: 0 }, 'ArrowRight', dims)).toEqual({ row: 1, col: 1 });
    expect(moveCell({ row: 1, col: 1 }, 'ArrowLeft', dims)).toEqual({ row: 1, col: 0 });
  });
  it('returns null at the edges', () => {
    expect(moveCell({ row: 2, col: 0 }, 'Enter', dims)).toBeNull();
    expect(moveCell({ row: 0, col: 0 }, 'ArrowUp', dims)).toBeNull();
    expect(moveCell({ row: 0, col: 1 }, 'ArrowRight', dims)).toBeNull();
    expect(moveCell({ row: 0, col: 0 }, 'ArrowLeft', dims)).toBeNull();
  });
  it('knows navigation keys', () => {
    expect(isNavKey('Enter')).toBe(true);
    expect(isNavKey('Tab')).toBe(false);
  });
});

describe('parsePastedBlock', () => {
  it('returns null for a single value', () => {
    expect(parsePastedBlock('12')).toBeNull();
    expect(parsePastedBlock('12\n')).toBeNull();
  });
  it('splits rows and cells', () => {
    expect(parsePastedBlock('1\t2\r\n3\t4\r\n')).toEqual([
      ['1', '2'],
      ['3', '4'],
    ]);
    expect(parsePastedBlock('1\n2\n3')).toEqual([['1'], ['2'], ['3']]);
  });
  it('keeps blank cells', () => {
    expect(parsePastedBlock('1\t\t3')).toEqual([['1', '', '3']]);
  });
});

describe('planPaste', () => {
  const columns = [
    { name: 'Quiz 1', max: 20 },
    { name: 'Quiz 2', max: 10 },
  ];
  it('places cells from the start position', () => {
    const plan = planPaste({
      block: [
        ['5', '6'],
        ['7', ''],
      ],
      start: { row: 1, col: 0 },
      rowCount: 5,
      columns,
    });
    expect(plan).toEqual({
      ok: true,
      cells: [
        { row: 1, col: 0, value: 5 },
        { row: 1, col: 1, value: 6 },
        { row: 2, col: 0, value: 7 },
        { row: 2, col: 1, value: null },
      ],
      skippedRows: 0,
      skippedCols: 0,
    });
  });
  it('clips rows and columns outside the grid', () => {
    const plan = planPaste({
      block: [
        ['1', '2', '3'],
        ['4', '5', '6'],
        ['7', '8', '9'],
      ],
      start: { row: 1, col: 1 },
      rowCount: 3,
      columns,
    });
    expect(plan.ok).toBe(true);
    if (plan.ok) {
      expect(plan.cells).toEqual([
        { row: 1, col: 1, value: 1 },
        { row: 2, col: 1, value: 4 },
      ]);
      expect(plan.skippedRows).toBe(1);
      expect(plan.skippedCols).toBe(2);
    }
  });
  it('aborts on one invalid value and names it', () => {
    const plan = planPaste({
      block: [
        ['5', '6'],
        ['7', '11'],
      ],
      start: { row: 0, col: 0 },
      rowCount: 5,
      columns,
      rowLabels: ['Ayesha', 'Imran'],
    });
    expect(plan).toEqual({ ok: false, error: 'Nothing was pasted. Imran, Quiz 2: The maximum is 10.' });
  });
  it('uses row numbers without labels', () => {
    const plan = planPaste({ block: [['x']], start: { row: 2, col: 0 }, rowCount: 5, columns });
    expect(plan).toEqual({ ok: false, error: 'Nothing was pasted. Row 3, Quiz 1: Enter a number.' });
  });
});

describe('columnAverages and missingCount', () => {
  const marks = { a: { q1: 10, q2: 5 }, b: { q1: 20 }, c: { q1: 0 } };
  it('averages entered marks of the given students only', () => {
    const stats = columnAverages(['q1', 'q2'], ['a', 'b'], marks);
    expect(stats.q1).toEqual({ avg: 15, min: 10, max: 20, count: 2 });
    expect(stats.q2).toEqual({ avg: 5, min: 5, max: 5, count: 1 });
  });
  it('gives null for an empty column', () => {
    expect(columnAverages(['q3'], ['a'], marks).q3).toEqual({ avg: null, min: null, max: null, count: 0 });
  });
  it('counts students without a mark, zero is a mark', () => {
    expect(missingCount('q1', ['a', 'b', 'c', 'd'], marks)).toBe(1);
    expect(missingCount('q2', ['a', 'b', 'c'], marks)).toBe(2);
  });
});

describe('ID and marks paste', () => {
  const students: IdStudent[] = [
    { enrollmentId: 'e1', studentCode: '24301101', name: 'Ayesha Rahman', withdrawn: false },
    { enrollmentId: 'e2', studentCode: '24301102', name: 'Imran Khan', withdrawn: false },
    { enrollmentId: 'e3', studentCode: '24301103', name: 'Nusrat Akter', withdrawn: true },
  ];
  it('matches IDs, skips a header, flags the rest', () => {
    const rows = [
      ['Student ID', 'Mark'],
      ['24301101', '18'],
      ['2.4301102E7', '9.5'],
      ['24301103', '5'],
      ['99999999', '4'],
      ['24301101', 'abc'],
      ['24301102', ''],
    ];
    const result = analyzeIdMarks(rows, students, 20);
    expect(result.matched).toEqual([
      { enrollmentId: 'e1', code: '24301101', name: 'Ayesha Rahman', value: 18 },
      { enrollmentId: 'e2', code: '24301102', name: 'Imran Khan', value: 9.5 },
    ]);
    expect(result.unknown).toEqual(['24301103', '99999999']);
    expect(result.invalid).toEqual([{ code: '24301101', text: 'abc', error: 'Enter a number.' }]);
    expect(result.blank).toBe(1);
  });
  it('lets the last row win for a repeated ID', () => {
    const result = analyzeIdMarks(
      [
        ['24301101', '3'],
        ['24301101', '4'],
      ],
      students,
      20,
    );
    expect(result.matched).toHaveLength(1);
    expect(result.matched[0]?.value).toBe(4);
    expect(result.duplicates).toEqual(['24301101']);
  });
  it('flags marks above the maximum', () => {
    const result = analyzeIdMarks([['24301101', '25']], students, 20);
    expect(result.matched).toHaveLength(0);
    expect(result.invalid[0]?.error).toBe('The maximum is 20.');
  });
  it('parses tab, comma and space separated text', () => {
    expect(parseIdMarksText('1\t2\n3\t4')).toEqual([
      ['1', '2'],
      ['3', '4'],
    ]);
    expect(parseIdMarksText('1,2\n3,4')).toEqual([
      ['1', '2'],
      ['3', '4'],
    ]);
    expect(parseIdMarksText('1 2\n3   4\n')).toEqual([
      ['1', '2'],
      ['3', '4'],
    ]);
    expect(parseIdMarksText('  ')).toEqual([]);
  });
});

describe('bonus fill helpers', () => {
  it('defaults to 2, 1, 0 capped at the maximum', () => {
    expect(defaultBonusValues(4, 5)).toEqual([2, 1, 0, 0]);
    expect(defaultBonusValues(3, 1.5)).toEqual([1.5, 1, 0]);
    expect(defaultBonusValues(1, 5)).toEqual([2]);
  });
  it('counts students per band', () => {
    const result = countByBand({ a: 0, b: 0, c: 2, d: null }, ['a', 'b', 'c', 'd', 'e'], 3);
    expect(result).toEqual({ perBand: [2, 0, 1], none: 2 });
  });
});
