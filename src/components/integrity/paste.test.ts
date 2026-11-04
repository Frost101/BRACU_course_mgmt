import { describe, expect, it } from 'vitest';
import { isFractionColumn, parseCasePaste, parsePenaltyCell, parsePercentCell } from './paste';

const students = [
  { id: 'e1', code: '21301001', name: 'Test Student One' },
  { id: 'e2', code: '21301002', name: 'Test Student Two' },
  { id: 'e3', code: '21301003', name: 'Test Student Three' },
];

describe('parsePercentCell', () => {
  it('reads 12% and 12 as 12', () => {
    expect(parsePercentCell('12%')).toEqual({ kind: 'number', value: 12, hadPercentSign: true });
    expect(parsePercentCell('12')).toEqual({ kind: 'number', value: 12, hadPercentSign: false });
    expect(parsePercentCell(' 12.5 % ')).toEqual({ kind: 'number', value: 12.5, hadPercentSign: true });
  });
  it('reads *% as hidden and blank as blank', () => {
    expect(parsePercentCell('*%')).toEqual({ kind: 'hidden' });
    expect(parsePercentCell('*')).toEqual({ kind: 'hidden' });
    expect(parsePercentCell('')).toEqual({ kind: 'blank' });
    expect(parsePercentCell('abc')).toEqual({ kind: 'invalid' });
    expect(parsePercentCell('-5')).toEqual({ kind: 'invalid' });
  });
});

describe('isFractionColumn', () => {
  it('needs numbers that are all 1 or less and have no percent sign', () => {
    expect(isFractionColumn(['0.12', '0.5', '1'].map(parsePercentCell))).toBe(true);
    expect(isFractionColumn(['0.12', '12'].map(parsePercentCell))).toBe(false);
    expect(isFractionColumn(['0%', '1%'].map(parsePercentCell))).toBe(false);
    expect(isFractionColumn(['*%', ''].map(parsePercentCell))).toBe(false);
  });
});

describe('parsePenaltyCell', () => {
  it('uses the absolute value and treats zero as none', () => {
    expect(parsePenaltyCell('-3')).toEqual({ ok: true, value: 3 });
    expect(parsePenaltyCell('2')).toEqual({ ok: true, value: 2 });
    expect(parsePenaltyCell('0')).toEqual({ ok: true, value: null });
    expect(parsePenaltyCell('')).toEqual({ ok: true, value: null });
    expect(parsePenaltyCell('x').ok).toBe(false);
  });
});

describe('parseCasePaste', () => {
  it('reads fractions as percentages and offers to read them as given', () => {
    const rows = [
      ['21301001', '0.62', '0.18', 'https://example.edu/r/1', ''],
      ['21301002', '0.05', '*%', '', ''],
    ];
    const auto = parseCasePaste(rows, students);
    expect(auto.fractionColumns).toEqual({ similarity: true, ai: true });
    expect(auto.appliedFractions).toEqual({ similarity: true, ai: true });
    expect(auto.rows.map((row) => [row.similarity, row.aiPercent])).toEqual([
      [62, 18],
      [5, null],
    ]);
    const given = parseCasePaste(rows, students, 'asGiven');
    expect(given.appliedFractions).toEqual({ similarity: false, ai: false });
    expect(given.rows.map((row) => [row.similarity, row.aiPercent])).toEqual([
      [0.62, 0.18],
      [0.05, null],
    ]);
  });

  it('keeps percent values as given when they carry a sign', () => {
    const summary = parseCasePaste([['21301001', '12%', '1%', '', '']], students);
    expect(summary.fractionColumns).toEqual({ similarity: false, ai: false });
    expect(summary.rows[0]?.similarity).toBe(12);
    expect(summary.rows[0]?.aiPercent).toBe(1);
  });

  it('stores no AI value for *% and adds the note', () => {
    const summary = parseCasePaste([['21301001', '30%', '*%', '', '']], students);
    const row = summary.rows[0];
    expect(row?.aiPercent).toBeNull();
    expect(row?.aiHidden).toBe(true);
    expect(row?.note).toBe('AI under 20% (*%)');
    expect(summary.hiddenAi).toBe(1);
  });

  it('picks the status: penalty wins, then 20 or more opens, else cleared', () => {
    const summary = parseCasePaste(
      [
        ['21301001', '5%', '2%', '', '-2'],
        ['21301002', '20%', '2%', '', ''],
        ['21301003', '5%', '20%', '', '0'],
        ['21301001', '19.99%', '0%', '', ''],
      ],
      students,
    );
    expect(summary.rows.map((row) => row.status)).toEqual(['penalized', 'open', 'open', 'cleared']);
    expect(summary.rows[0]?.penalty).toBe(2);
    expect(summary.rows[2]?.penalty).toBeNull();
  });

  it('drops links that are not http or https and flags bad rows', () => {
    const summary = parseCasePaste(
      [
        ['21301001', '30%', '10%', 'javascript:alert(1)', ''],
        ['21301002', '30%', '10%', 'https://example.edu/x', ''],
        ['00000000', '30%', '10%', '', ''],
        ['21301003', 'abc', '10%', '', ''],
        ['21301003', '130%', '10%', '', ''],
      ],
      students,
    );
    expect(summary.rows[0]?.link).toBeNull();
    expect(summary.rows[0]?.linkDropped).toBe(true);
    expect(summary.rows[1]?.link).toBe('https://example.edu/x');
    expect(summary.droppedLinks).toBe(1);
    expect(summary.unknownIds).toBe(1);
    expect(summary.invalidValues).toBe(2);
    expect(summary.ready).toHaveLength(2);
  });
});
