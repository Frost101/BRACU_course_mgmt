import { describe, expect, it } from 'vitest';
import { computeCourseResults } from './course';
import { GRADING, adj, comp, enrollment, item } from './fixtures';
import { computeStat } from './stats';
import type { GMark, GradingConfig } from './types';

const grading: GradingConfig = {
  scale: [
    { letter: 'A', min: 8, points: 4 },
    { letter: 'B', min: 5, points: 3 },
    { letter: 'F', min: 0, points: 0 },
  ],
  roundTotal: true,
  noBumpThresholds: [],
  capTotal: true,
};

const components = [comp('q', { weight: 10 })];
const items = [item('i1', 'q', 10), item('i2', 'q', 10, { position: 1, published: false })];
const marks: GMark[] = [
  { itemId: 'i1', enrollmentId: 'e1', score: 8 },
  { itemId: 'i1', enrollmentId: 'e2', score: 6 },
  { itemId: 'i1', enrollmentId: 'e4', score: 10 },
  { itemId: 'ghost', enrollmentId: 'e1', score: 99 },
];
const enrollments = [
  enrollment('e1'),
  enrollment('e2'),
  enrollment('e3'),
  enrollment('e4', { status: 'withdrawn' }),
];

function run(overrides: { enrollments?: typeof enrollments; items?: typeof items; audience?: 'staff' | 'student' } = {}) {
  return computeCourseResults({
    enrollments: overrides.enrollments ?? enrollments,
    components,
    items: overrides.items ?? [items[0]].flatMap((i) => (i ? [i] : [])),
    marks,
    adjustments: [],
    grading,
    audience: overrides.audience ?? 'staff',
  });
}

describe('computeStat', () => {
  it('computes the median for odd and even counts', () => {
    expect(computeStat([3, 1, 2]).median).toBe(2);
    expect(computeStat([4, 1, 3, 2]).median).toBe(2.5);
    expect(computeStat([7]).median).toBe(7);
  });

  it('returns nulls for no values', () => {
    expect(computeStat([])).toEqual({ avg: null, min: null, max: null, median: null, count: 0 });
  });

  it('cleans the average', () => {
    expect(computeStat([1, 1, 2]).avg).toBe(1.333333);
  });
});

describe('computeCourseResults', () => {
  it('computes a result for every enrollment', () => {
    const r = run();
    expect(Object.keys(r.results).sort()).toEqual(['e1', 'e2', 'e3', 'e4']);
    expect(r.results.e1?.letter).toBe('A');
    expect(r.results.e4?.finalLetter).toBe('W');
  });

  it('excludes blanks and withdrawn students from item stats', () => {
    const stat = run().itemStats.i1;
    expect(stat).toEqual({ avg: 7, min: 6, max: 8, median: 7, count: 2 });
  });

  it('averages components and totals over active students, counting blanks as 0', () => {
    const r = run();
    expect(r.componentStats.q).toEqual({ avg: 4.666667, min: 0, max: 8, median: 6, count: 3 });
    expect(r.totalStats).toEqual({ avg: 4.666667, min: 0, max: 8, median: 6, count: 3 });
  });

  it('builds the distribution over students with a letter', () => {
    const r = run();
    expect(r.withLetterCount).toBe(3);
    expect(r.distribution).toEqual([
      { letter: 'A', count: 1, percent: 33.333333 },
      { letter: 'B', count: 1, percent: 33.333333 },
      { letter: 'F', count: 1, percent: 33.333333 },
    ]);
    expect(r.specialCounts).toEqual({ W: 1, I: 0, P: 0 });
  });

  it('keeps special grades and withdrawn students out of the distribution base', () => {
    const r = run({
      enrollments: [
        enrollment('e1'),
        enrollment('e2'),
        enrollment('e3', { specialGrade: 'I' }),
        enrollment('e4', { status: 'withdrawn', specialGrade: 'P' }),
        enrollment('e5', { specialGrade: 'P' }),
      ],
    });
    expect(r.withLetterCount).toBe(2);
    expect(r.distribution).toEqual([
      { letter: 'A', count: 1, percent: 50 },
      { letter: 'B', count: 1, percent: 50 },
      { letter: 'F', count: 0, percent: 0 },
    ]);
    expect(r.specialCounts).toEqual({ W: 1, I: 1, P: 1 });
    expect(r.totalStats.count).toBe(4);
  });

  it('gives null percents when nobody has a letter', () => {
    const r = run({ enrollments: [enrollment('e1', { specialGrade: 'I' })] });
    expect(r.withLetterCount).toBe(0);
    expect(r.distribution.every((d) => d.percent === null)).toBe(true);
    expect(r.totalStats.avg).toBe(8);
  });

  it('lists distribution rows in descending min order', () => {
    const r = computeCourseResults({ enrollments: [], components: [], items: [], marks: [], adjustments: [], grading: { ...grading, scale: [...grading.scale].reverse() }, audience: 'staff' });
    expect(r.distribution.map((d) => d.letter)).toEqual(['A', 'B', 'F']);
    expect(r.totalStats.count).toBe(0);
  });

  it('only reports stats for published items to the student audience', () => {
    const all = [item('i1', 'q', 10), item('i2', 'q', 10, { position: 1, published: false })];
    expect(Object.keys(run({ items: all, audience: 'staff' }).itemStats)).toEqual(['i1', 'i2']);
    expect(Object.keys(run({ items: all, audience: 'student' }).itemStats)).toEqual(['i1']);
  });

  it('passes adjustments through to each student', () => {
    const r = computeCourseResults({
      enrollments: [enrollment('e1'), enrollment('e2')],
      components,
      items: [],
      marks: [],
      adjustments: [adj('a', 3, { enrollmentId: 'e2' })],
      grading: GRADING,
      audience: 'staff',
    });
    expect(r.results.e1?.total).toBe(0);
    expect(r.results.e2?.total).toBe(3);
  });
});
