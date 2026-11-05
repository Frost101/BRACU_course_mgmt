import { describe, expect, it } from 'vitest';
import { computeStudentResult } from './student';
import { GRADING, adj, comp, enrollment, item } from './fixtures';
import { defaultPredictorPcts, predict, requiredForGrades } from './predict';
import type { GradingConfig } from './types';

const quiz = comp('quiz', { weight: 15, aggregation: 'best_n', bestN: 3 });
const quizItems = [
  item('q1', 'quiz', 20, { position: 0 }),
  item('q2', 'quiz', 20, { position: 1 }),
  item('q3', 'quiz', 20, { position: 2, published: false }),
  item('q4', 'quiz', 20, { position: 3, published: false }),
];
const base = { enrollment: enrollment('e1'), components: [quiz], items: quizItems, grading: GRADING };

describe('predict', () => {
  it('fills unpublished quizzes with pct * max (best 3 of 4)', () => {
    const r = predict({ ...base, marks: { q2: 18 }, adjustments: [], pcts: { quiz: 0.9 } });
    expect(r.components[0]?.score).toBe(13.5); // ratios 0, 0.9, 0.9, 0.9: 15 * 2.7 / 3
    expect(r.total).toBe(13.5);
  });

  it('never uses marks of unpublished items', () => {
    const r = predict({ ...base, marks: { q2: 18, q3: 0, q4: 20 }, adjustments: [], pcts: { quiz: 0.9 } });
    expect(r.components[0]?.score).toBe(13.5);
  });

  it('counts only adjustments that are visible to the student', () => {
    const adjustments = [adj('seen', 1), adj('hidden', -5, { visibleToStudent: false })];
    const r = predict({ ...base, marks: { q2: 18 }, adjustments, pcts: { quiz: 0.9 } });
    expect(r.totalAdjustment).toBe(1);
    expect(r.total).toBe(14.5);
  });

  it('gives unpublished bonus items 0 and published ones their mark', () => {
    const exam = comp('exam', { weight: 10 });
    const items = [
      item('e1', 'exam', 10, { published: false }),
      item('g1', 'exam', 2, { kind: 'bonus', published: false }),
      item('g2', 'exam', 2, { kind: 'bonus', published: true }),
    ];
    const input = { enrollment: enrollment('e1'), components: [exam], items, grading: GRADING, adjustments: [] };
    const r = predict({ ...input, marks: { g1: 2, g2: 1 }, pcts: { exam: 0.5 } });
    expect(r.components[0]?.score).toBe(6); // 10 * (5 + 0 + 1) / 10; the unpublished bonus mark is not used
  });

  it('uses weight * pct for a component without regular items, before the cap', () => {
    const project = comp('project', { weight: 10, aggregation: 'best_n', bestN: 3, position: 1 });
    const input = { enrollment: enrollment('e1'), components: [quiz, project], items: quizItems, grading: GRADING, marks: {} };
    const half = predict({ ...input, adjustments: [], pcts: { quiz: 0, project: 0.5 } });
    expect(half.components[1]?.score).toBe(5);
    const bumped = predict({ ...input, adjustments: [adj('plus', 3, { componentId: 'project' })], pcts: { quiz: 0, project: 1 } });
    expect(bumped.components[1]?.score).toBe(10);
    // Points on a component without items count as they are, the same as in the real result.
    const plus = predict({ ...input, adjustments: [adj('plus', 3, { componentId: 'project' })], pcts: { quiz: 0, project: 0.5 } });
    expect(plus.components[1]?.score).toBe(8);
  });

  it('falls back to 0.7 for a missing pct and clamps out-of-range ones', () => {
    const run = (pct: number | undefined) =>
      predict({ ...base, marks: {}, adjustments: [], pcts: pct === undefined ? {} : { quiz: pct } }).components[0]?.score;
    expect(run(undefined)).toBe(run(0.7));
    expect(run(5)).toBe(run(1));
    expect(run(-1)).toBe(run(0));
  });
});

describe('defaultPredictorPcts', () => {
  it('uses earned over possible so far, clamped to 0..1, or 0.7 with nothing published', () => {
    const project = comp('project', { weight: 10, position: 1 });
    const capped = comp('capped', { weight: 10, position: 2 });
    const result = computeStudentResult({
      enrollment: enrollment('e1'),
      components: [quiz, project, capped],
      items: [...quizItems, item('cap-1', 'capped', 10)],
      marks: { q2: 18, 'cap-1': 10 },
      adjustments: [adj('plus', 20, { componentId: 'capped' })],
      grading: GRADING,
      audience: 'student',
    });
    // quiz: 15 * 0.9 / 3 = 4.5 earned of 15 * 2 / 3 = 10 possible
    expect(defaultPredictorPcts(result)).toEqual({ quiz: 0.45, project: 0.7, capped: 1 });
  });
});

describe('requiredForGrades', () => {
  const grading: GradingConfig = {
    scale: [
      { letter: 'A', min: 90, points: 4 },
      { letter: 'B', min: 55, points: 3 },
      { letter: 'C', min: 40, points: 2 },
      { letter: 'F', min: 0, points: 0 },
    ],
    roundTotal: true,
    noBumpThresholds: [],
    capTotal: true,
  };
  const exam = comp('exam', { weight: 80 });
  const rest = comp('rest', { weight: 20, position: 1 });
  const items = [item('x', 'exam', 80), item('y', 'rest', 20, { published: false })];
  const input = { enrollment: enrollment('e1'), components: [exam, rest], items, grading, adjustments: [] };

  it('reports secured, reachable and unreachable grades', () => {
    // Exam published at 40 of 80, so 60 is the most anyone can reach.
    const r = requiredForGrades({ ...input, marks: { x: 40, y: 20 } });
    expect(r.map((g) => [g.letter, g.status, g.neededPercent])).toEqual([
      ['A', 'unreachable', null],
      ['B', 'reachable', 72.5], // 54.5 needed in total, so 14.5 of 20
      ['C', 'secured', null],
      ['F', 'secured', null],
    ]);
  });

  it('rounds the needed percent up to 0.1', () => {
    const single = {
      enrollment: enrollment('e1'),
      components: [comp('all', { weight: 100 })],
      items: [item('only', 'all', 100, { published: false })],
      grading: { scale: [{ letter: 'A', min: 66.67, points: 4 }, { letter: 'F', min: 0, points: 0 }], roundTotal: false, noBumpThresholds: [], capTotal: true },
      adjustments: [],
      marks: {},
    };
    const [a] = requiredForGrades(single);
    expect(a).toMatchObject({ letter: 'A', status: 'reachable', neededPercent: 66.7 });
  });

  it('needs 89.5 percent for a rounded 90', () => {
    const single = {
      enrollment: enrollment('e1'),
      components: [comp('all', { weight: 100 })],
      items: [item('only', 'all', 100, { published: false })],
      grading,
      adjustments: [],
      marks: {},
    };
    expect(requiredForGrades(single)[0]).toMatchObject({ letter: 'A', neededPercent: 89.5 });
    expect(requiredForGrades(single)[1]).toMatchObject({ letter: 'B', neededPercent: 54.5 });
  });

  it('marks a grade secured when everything is published and already reached', () => {
    const published = [item('x', 'exam', 80), item('y', 'rest', 20)];
    const r = requiredForGrades({ ...input, items: published, marks: { x: 80, y: 20 } });
    expect(r.every((g) => g.status === 'secured' || g.letter === 'A')).toBe(true);
    expect(r[0]).toMatchObject({ letter: 'A', status: 'secured' });
  });

  it('ignores hidden adjustments', () => {
    const hidden = [adj('h', -50, { visibleToStudent: false })];
    const r = requiredForGrades({ ...input, adjustments: hidden, marks: { x: 40 } });
    expect(r[1]).toMatchObject({ letter: 'B', neededPercent: 72.5 });
  });

  it('does not leak the mark of an unpublished item', () => {
    const withLeak = requiredForGrades({ ...input, marks: { x: 40, y: 20 } });
    const without = requiredForGrades({ ...input, marks: { x: 40 } });
    expect(withLeak).toEqual(without);
  });
});
