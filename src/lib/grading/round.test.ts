import { describe, expect, it } from 'vitest';
import { GRADING } from './fixtures';
import { applyTotalRounding, clean, floor2, letterFor, roundHalfUp, scaleRowFor, suffixFor } from './round';

describe('roundHalfUp', () => {
  it('matches the PLAN examples', () => {
    expect(roundHalfUp(2.675, 2)).toBe(2.68);
    expect(roundHalfUp(84.49999999999999, 0)).toBe(85);
    expect(roundHalfUp(84.4999, 0)).toBe(84);
    expect(roundHalfUp(-2.5, 0)).toBe(-3);
  });

  it('rounds halves away from zero and never returns negative zero', () => {
    expect(roundHalfUp(0.5, 0)).toBe(1);
    expect(roundHalfUp(1.005, 2)).toBe(1.01);
    expect(Object.is(roundHalfUp(-0.2, 0), 0)).toBe(true);
  });

  it('passes non-finite numbers through', () => {
    expect(roundHalfUp(Number.NaN, 2)).toBeNaN();
    expect(roundHalfUp(Number.POSITIVE_INFINITY, 2)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('clean and floor2', () => {
  it('removes binary noise at 6 decimals', () => {
    expect(clean(0.1 + 0.2)).toBe(0.3);
    expect(clean(14.687500000000002)).toBe(14.6875);
  });

  it('floors to 2 decimals without float surprises', () => {
    expect(floor2(96.9975)).toBe(96.99);
    expect(floor2(89.995)).toBe(89.99);
    expect(floor2(0.29)).toBe(0.29);
    expect(floor2(4.1)).toBe(4.1);
  });
});

describe('applyTotalRounding', () => {
  const rounded = (t: number) => applyTotalRounding(t, GRADING);

  it('keeps totals in [96.5, 97) unrounded', () => {
    expect(rounded(96.9975)).toBe(96.99);
    expect(rounded(96.5)).toBe(96.5);
    expect(rounded(96.49)).toBe(96);
  });

  it('rounds half up elsewhere', () => {
    expect(rounded(89.5)).toBe(90);
    expect(rounded(84.5)).toBe(85);
    expect(rounded(49.5)).toBe(50);
    expect(rounded(49.49)).toBe(49);
    expect(rounded(97)).toBe(97);
  });

  it('floors to 2 decimals when roundTotal is false', () => {
    expect(applyTotalRounding(89.995, { ...GRADING, roundTotal: false })).toBe(89.99);
  });
});

describe('letters', () => {
  const cases: Array<[number, string, number]> = [
    [100, 'A+', 4.0],
    [97, 'A+', 4.0],
    [96.99, 'A', 4.0],
    [90, 'A', 4.0],
    [89.99, 'A-', 3.7],
    [85, 'A-', 3.7],
    [84, 'B+', 3.3],
    [80, 'B+', 3.3],
    [79, 'B', 3.0],
    [75, 'B', 3.0],
    [74, 'B-', 2.7],
    [70, 'B-', 2.7],
    [69, 'C+', 2.3],
    [65, 'C+', 2.3],
    [64, 'C', 2.0],
    [60, 'C', 2.0],
    [59, 'C-', 1.7],
    [57, 'C-', 1.7],
    [56, 'D+', 1.3],
    [55, 'D+', 1.3],
    [54, 'D', 1.0],
    [52, 'D', 1.0],
    [51, 'D-', 0.7],
    [50, 'D-', 0.7],
    [49, 'F', 0],
    [0, 'F', 0],
  ];

  it.each(cases)('maps %s to %s', (rounded, letter, points) => {
    expect(letterFor(rounded, GRADING.scale)).toBe(letter);
    expect(scaleRowFor(rounded, GRADING.scale)?.points).toBe(points);
  });

  it('does not depend on the order of the scale', () => {
    expect(letterFor(88, [...GRADING.scale].reverse())).toBe('A-');
  });

  it('falls back to the lowest row below every min, and to F for an empty scale', () => {
    expect(letterFor(-1, GRADING.scale)).toBe('F');
    expect(letterFor(5, [{ letter: 'Z', min: 10, points: 0 }])).toBe('Z');
    expect(letterFor(5, [])).toBe('F');
  });

  it('derives the suffix from the letter', () => {
    expect(suffixFor('A+')).toBe('PLUS');
    expect(suffixFor('B-')).toBe('MINUS');
    expect(suffixFor('C')).toBe('PLAIN');
    expect(suffixFor('F')).toBe('PLAIN');
  });
});
