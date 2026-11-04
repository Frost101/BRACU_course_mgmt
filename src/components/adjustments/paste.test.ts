import { describe, expect, it } from 'vitest';
import { parseAdjustmentPaste, parsePoints, readPastedRows } from './paste';

const students = [
  { id: 'e1', code: '21301001', name: 'Test Student One' },
  { id: 'e2', code: '21301002', name: 'Test Student Two' },
];

describe('parsePoints', () => {
  it('reads signed numbers with up to 2 decimals', () => {
    expect(parsePoints('2')).toEqual({ ok: true, value: 2 });
    expect(parsePoints('+1.5')).toEqual({ ok: true, value: 1.5 });
    expect(parsePoints('-0.25')).toEqual({ ok: true, value: -0.25 });
    expect(parsePoints('−3')).toEqual({ ok: true, value: -3 });
    expect(parsePoints(' .5 ')).toEqual({ ok: true, value: 0.5 });
  });
  it('rejects blanks, text, zero, long decimals and huge values', () => {
    expect(parsePoints('').ok).toBe(false);
    expect(parsePoints('two').ok).toBe(false);
    expect(parsePoints('0').ok).toBe(false);
    expect(parsePoints('-0').ok).toBe(false);
    expect(parsePoints('1.234').ok).toBe(false);
    expect(parsePoints('1001').ok).toBe(false);
  });
});

describe('readPastedRows', () => {
  it('drops blank lines and a header row', () => {
    const rows = readPastedRows('Student ID\tPoints\n21301001\t2\n\n21301002\t-1\tLate\n');
    expect(rows).toEqual([
      ['21301001', '2'],
      ['21301002', '-1', 'Late'],
    ]);
  });
});

describe('parseAdjustmentPaste', () => {
  it('matches IDs, flags unknown IDs and bad points, keeps the reason', () => {
    const summary = parseAdjustmentPaste(
      [
        ['21301001', '2', 'Great question'],
        ['21301002', 'x'],
        ['99999999', '1'],
        ['2.1301002E7', '-1.5'],
      ],
      students,
    );
    expect(summary.ready.map((row) => [row.enrollmentId, row.points, row.reason])).toEqual([
      ['e1', 2, 'Great question'],
      ['e2', -1.5, ''],
    ]);
    expect(summary.unknownIds).toBe(1);
    expect(summary.invalidPoints).toBe(1);
    expect(summary.rows[1]?.problems).toEqual(['Not a number.']);
    expect(summary.rows[2]?.problems[0]).toMatch(/active student/);
  });
});
