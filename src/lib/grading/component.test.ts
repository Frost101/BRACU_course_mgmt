import { describe, expect, it } from 'vitest';
import { computeComponentMarks, computeComponentScore, type ComponentScoreInput } from './component';
import { adj, comp, item } from './fixtures';

describe('computeComponentScore: sum', () => {
  const component = comp('c', { weight: 10 });
  const items = [
    item('a', 'c', 10, { position: 0 }),
    item('b', 'c', 10, { position: 1, published: false }),
    item('bonus', 'c', 2, { position: 2, kind: 'bonus' }),
    item('hidden-bonus', 'c', 5, { position: 3, kind: 'bonus', published: false }),
  ];
  const marks = { a: 8, b: 6, bonus: 1, 'hidden-bonus': 5 };

  it('staff sees every item', () => {
    const r = computeComponentScore({ component, items, marks, adjustments: [], audience: 'staff' });
    expect(r.score).toBe(10); // 10 * (8 + 6 + 1 + 5) / 20 = 10
    expect(r.possibleSoFar).toBe(10);
    expect(r.items.map((i) => i.itemId)).toEqual(['a', 'b', 'bonus', 'hidden-bonus']);
  });

  it('student sees published items only', () => {
    const r = computeComponentScore({ component, items, marks, adjustments: [], audience: 'student' });
    expect(r.score).toBe(4.5); // 10 * (8 + 1) / 20
    expect(r.possibleSoFar).toBe(5); // 10 * 10 / 20
    expect(r.items.map((i) => i.itemId)).toEqual(['a', 'bonus']);
  });

  it('counts a blank mark as 0 but reports it as null', () => {
    const r = computeComponentScore({ component, items, marks: { a: 5 }, adjustments: [], audience: 'student' });
    expect(r.score).toBe(2.5);
    expect(r.items.find((i) => i.itemId === 'bonus')?.score).toBeNull();
    expect(r.items.find((i) => i.itemId === 'bonus')?.percent).toBeNull();
    expect(r.items.find((i) => i.itemId === 'a')?.percent).toBe(50);
  });

  it('ignores marks of items that do not exist', () => {
    const r = computeComponentScore({ component, items, marks: { a: 10, ghost: 99 }, adjustments: [], audience: 'staff' });
    expect(r.score).toBe(5);
  });

  it('orders items by position, not by input order', () => {
    const shuffled = [items[2], items[0], items[1]].flatMap((i) => (i ? [i] : []));
    const r = computeComponentScore({ component, items: shuffled, marks, adjustments: [], audience: 'staff' });
    expect(r.items.map((i) => i.itemId)).toEqual(['a', 'b', 'bonus']);
  });
});

describe('computeComponentScore: average and best_n', () => {
  it('averages score/max over all regular items', () => {
    const component = comp('c', { aggregation: 'average', weight: 10 });
    const items = [item('x', 'c', 10, { position: 0 }), item('y', 'c', 20, { position: 1 }), item('z', 'c', 5, { position: 2 })];
    const staff = computeComponentScore({ component, items, marks: { x: 5, y: 20 }, adjustments: [], audience: 'staff' });
    expect(staff.score).toBe(5); // 10 * (0.5 + 1 + 0) / 3
    expect(staff.possibleSoFar).toBe(10);

    const withHidden = items.map((i) => (i.id === 'y' ? { ...i, published: false } : i));
    const student = computeComponentScore({ component, items: withHidden, marks: { x: 5, y: 20 }, adjustments: [], audience: 'student' });
    expect(student.score).toBe(1.666667); // 10 * 0.5 / 3
    expect(student.possibleSoFar).toBe(6.666667); // 10 * 2 / 3
  });

  it('takes the best N ratios and marks them as counted', () => {
    const component = comp('c', { aggregation: 'best_n', bestN: 2, weight: 20 });
    const items = [item('q1', 'c', 10, { position: 0 }), item('q2', 'c', 10, { position: 1 }), item('q3', 'c', 10, { position: 2 })];
    const r = computeComponentScore({ component, items, marks: { q1: 5, q2: 9 }, adjustments: [], audience: 'staff' });
    expect(r.score).toBe(14); // 20 * (0.9 + 0.5) / 2
    expect(r.possibleSoFar).toBe(20);
    expect(r.items.map((i) => [i.itemId, i.counted])).toEqual([
      ['q1', true],
      ['q2', true],
      ['q3', false],
    ]);
  });

  it('ranks by ratio, not by raw score', () => {
    const component = comp('c', { aggregation: 'best_n', bestN: 1, weight: 10 });
    const items = [item('big', 'c', 100, { position: 0 }), item('small', 'c', 10, { position: 1 })];
    const r = computeComponentScore({ component, items, marks: { big: 50, small: 9 }, adjustments: [], audience: 'staff' });
    expect(r.score).toBe(9);
    expect(r.items.find((i) => i.itemId === 'small')?.counted).toBe(true);
  });

  it('uses k = min(N, visible items) and never clamps N to the item count', () => {
    const component = comp('c', { aggregation: 'best_n', bestN: 3, weight: 15 });
    const items = [item('q1', 'c', 20, { position: 0 }), item('q2', 'c', 20, { position: 1 })];
    const r = computeComponentScore({ component, items, marks: { q1: 20, q2: 20 }, adjustments: [], audience: 'staff' });
    expect(r.score).toBe(10); // 15 * 2 / 3
    expect(r.possibleSoFar).toBe(10);

    const one = items.map((i) => (i.id === 'q2' ? { ...i, published: false } : i));
    const student = computeComponentScore({ component, items: one, marks: { q1: 10, q2: 20 }, adjustments: [], audience: 'student' });
    expect(student.score).toBe(2.5); // 15 * 0.5 / 3
    expect(student.possibleSoFar).toBe(5); // 15 * 1 / 3
  });

  it('treats a missing bestN as all regular items and a bestN below 1 as 1', () => {
    const items = [item('a', 'c', 10, { position: 0 }), item('b', 'c', 10, { position: 1 })];
    const marks = { a: 10, b: 0 };
    const all = computeComponentScore({ component: comp('c', { aggregation: 'best_n', bestN: null, weight: 10 }), items, marks, adjustments: [], audience: 'staff' });
    expect(all.score).toBe(5);
    const one = computeComponentScore({ component: comp('c', { aggregation: 'best_n', bestN: 0, weight: 10 }), items, marks, adjustments: [], audience: 'staff' });
    expect(one.score).toBe(10);
  });

  it('ignores bonus items outside sum components', () => {
    const base = [item('a', 'c', 10, { position: 0 })];
    const withBonus = [...base, item('bonus', 'c', 5, { position: 1, kind: 'bonus' })];
    for (const aggregation of ['average', 'best_n'] as const) {
      const component = comp('c', { aggregation, bestN: 1, weight: 10 });
      const marks = { a: 5, bonus: 5 };
      const plain = computeComponentScore({ component, items: base, marks, adjustments: [], audience: 'staff' });
      const bonus = computeComponentScore({ component, items: withBonus, marks, adjustments: [], audience: 'staff' });
      expect(bonus.score).toBe(plain.score);
      expect(bonus.items.map((i) => i.itemId)).toEqual(['a']);
    }
  });
});

describe('computeComponentScore: empty components, caps, decimals, adjustments', () => {
  it('scores 0 when there are no regular items or the maximum is 0', () => {
    const empty = computeComponentScore({ component: comp('c'), items: [], marks: {}, adjustments: [], audience: 'staff' });
    expect([empty.score, empty.possibleSoFar]).toEqual([0, 0]);

    const bonusOnly = [item('bonus', 'c', 5, { kind: 'bonus' })];
    const b = computeComponentScore({ component: comp('c'), items: bonusOnly, marks: { bonus: 5 }, adjustments: [], audience: 'staff' });
    expect(b.score).toBe(0);

    const zeroMax = [item('z', 'c', 0)];
    for (const aggregation of ['sum', 'average', 'best_n'] as const) {
      const r = computeComponentScore({ component: comp('c', { aggregation, bestN: 1 }), items: zeroMax, marks: { z: 0 }, adjustments: [], audience: 'staff' });
      expect(r.score).toBe(0);
      expect(r.possibleSoFar).toBe(0);
    }
  });

  it('caps at the weight only when capAtWeight is on', () => {
    const items = [item('a', 'c', 10, { position: 0 }), item('g', 'c', 5, { position: 1, kind: 'bonus' })];
    const marks = { a: 10, g: 5 };
    const capped = computeComponentScore({ component: comp('c', { weight: 10, capAtWeight: true }), items, marks, adjustments: [], audience: 'staff' });
    expect(capped.score).toBe(10);
    const open = computeComponentScore({ component: comp('c', { weight: 10, capAtWeight: false }), items, marks, adjustments: [], audience: 'staff' });
    expect(open.score).toBe(15);
  });

  it('never goes below 0, with or without a cap', () => {
    const items = [item('a', 'c', 10)];
    for (const capAtWeight of [true, false]) {
      const r = computeComponentScore({ component: comp('c', { capAtWeight }), items, marks: { a: 1 }, adjustments: [adj('x', -5, { componentId: 'c' })], audience: 'staff' });
      expect(r.score).toBe(0);
      expect(r.adjustment).toBe(-5);
    }
  });

  it('rounds to decimals when set and cleans otherwise', () => {
    const items = [item('a', 'c', 10, { position: 0 }), item('b', 'c', 10, { position: 1 })];
    const marks = { a: 9, b: 8.5 };
    const two = computeComponentScore({ component: comp('c', { weight: 5, decimals: 2 }), items, marks, adjustments: [], audience: 'staff' });
    expect(two.score).toBe(4.38); // 5 * 17.5 / 20 = 4.375
    const none = computeComponentScore({ component: comp('c', { weight: 5, decimals: null }), items, marks, adjustments: [], audience: 'staff' });
    expect(none.score).toBe(4.375);
    const zero = computeComponentScore({ component: comp('c', { weight: 5, decimals: 0 }), items, marks, adjustments: [], audience: 'staff' });
    expect(zero.score).toBe(4);
  });

  it('adds only component adjustments that the audience can see', () => {
    const items = [item('a', 'c', 10)];
    const adjustments = [
      adj('visible', 1, { componentId: 'c' }),
      adj('hidden', 2, { componentId: 'c', visibleToStudent: false }),
      adj('elsewhere', 4, { componentId: 'other' }),
      adj('total', 8, { componentId: null }),
    ];
    const staff = computeComponentScore({ component: comp('c'), items, marks: { a: 5 }, adjustments, audience: 'staff' });
    expect([staff.adjustment, staff.score]).toEqual([3, 8]);
    const student = computeComponentScore({ component: comp('c'), items, marks: { a: 5 }, adjustments, audience: 'student' });
    expect([student.adjustment, student.score]).toEqual([1, 6]);
  });

  it('applies the cap after adjustments', () => {
    const r = computeComponentScore({
      component: comp('c', { weight: 10 }),
      items: [item('a', 'c', 10)],
      marks: { a: 9 },
      adjustments: [adj('x', 3, { componentId: 'c' })],
      audience: 'staff',
    });
    expect(r.score).toBe(10);
  });
});

describe('computeComponentScore: points on a component are marks of that component', () => {
  it('weights quiz points like the quizzes: best 3 of 4 out of 20, weight 15', () => {
    const component = comp('quiz', { weight: 15, aggregation: 'best_n', bestN: 3 });
    const items = [1, 2, 3, 4].map((n) => item(`q${n}`, 'quiz', 20, { position: n }));
    const marks = { q1: 16, q2: 18, q3: 14, q4: 10 }; // best 3 = 48, and 48 / 4 = 12
    expect(computeComponentScore({ component, items, marks, adjustments: [], audience: 'staff' }).score).toBe(12);
    const r = computeComponentScore({ component, items, marks, adjustments: [adj('b', 2, { componentId: 'quiz' })], audience: 'staff' });
    expect(r.score).toBe(12.5); // (48 + 2) / 4
    expect(r.adjustment).toBe(0.5);
  });

  it('weights midterm points like the questions: out of 30, weight 25, 2 decimals', () => {
    const component = comp('mid', { weight: 25, decimals: 2 });
    const items = [item('m1', 'mid', 12, { position: 0 }), item('m2', 'mid', 10, { position: 1 }), item('m3', 'mid', 8, { position: 2 })];
    const r = computeComponentScore({ component, items, marks: { m1: 10, m2: 8, m3: 6 }, adjustments: [adj('b', 2, { componentId: 'mid' })], audience: 'staff' });
    expect(r.score).toBe(21.67); // ROUND((24 + 2) * 25 / 30, 2)
  });

  it('adds final points next to the grace marks, with no cap', () => {
    const component = comp('final', { weight: 40, decimals: 2, capAtWeight: false });
    const items = [
      item('f1', 'final', 13, { position: 0 }),
      item('f2', 'final', 20, { position: 1 }),
      item('f3', 'final', 12, { position: 2 }),
      item('grace', 'final', 2, { position: 3, kind: 'bonus' }),
    ];
    const marks = { f1: 13, f2: 20, f3: 12, grace: 2 };
    const r = computeComponentScore({ component, items, marks, adjustments: [adj('b', 1, { componentId: 'final' })], audience: 'staff' });
    expect(r.score).toBe(42.67); // ROUND((45 + 2 + 1) * 40 / 45, 2)
  });

  it('takes a penalty from the assignment marks before weighting', () => {
    const component = comp('asg', { weight: 5, decimals: 2 });
    const items = [item('a1', 'asg', 10, { position: 0 }), item('a2', 'asg', 10, { position: 1 })];
    const r = computeComponentScore({ component, items, marks: { a1: 8, a2: 9 }, adjustments: [adj('p', -2, { componentId: 'asg' })], audience: 'staff' });
    expect(r.score).toBe(3.75); // ROUND((17 - 2) / 4, 2)
  });

  it('weights points on an average component by the total of its max marks', () => {
    const component = comp('lab', { weight: 10, aggregation: 'average' });
    const items = [item('l1', 'lab', 5, { position: 0 }), item('l2', 'lab', 5, { position: 1 })];
    const r = computeComponentScore({ component, items, marks: { l1: 4, l2: 3 }, adjustments: [adj('b', 1, { componentId: 'lab' })], audience: 'staff' });
    expect(r.score).toBe(8); // 10 * (0.8 + 0.6) / 2 = 7, plus 1 * 10 / 10
  });

  it('counts points as they are while the component has no items', () => {
    const r = computeComponentScore({ component: comp('p', { weight: 15 }), items: [], marks: {}, adjustments: [adj('b', 2, { componentId: 'p' })], audience: 'staff' });
    expect(r.score).toBe(2);
  });

  it('still caps at the weight', () => {
    const component = comp('quiz', { weight: 15, aggregation: 'best_n', bestN: 3 });
    const items = [1, 2, 3].map((n) => item(`q${n}`, 'quiz', 20, { position: n }));
    const r = computeComponentScore({ component, items, marks: { q1: 20, q2: 19, q3: 20 }, adjustments: [adj('b', 5, { componentId: 'quiz' })], audience: 'staff' });
    expect(r.score).toBe(15); // (59 + 5) / 4 = 16, capped
  });
});

describe('computeComponentMarks', () => {
  /** earned * weight / outOf must give the score whenever no cap or rounding applies. */
  function expectWeightsTo(input: ComponentScoreInput) {
    const marks = computeComponentMarks(input);
    const score = computeComponentScore(input).score;
    expect(marks).not.toBeNull();
    if (marks === null) return;
    expect((marks.earned * input.component.weight) / marks.outOf).toBeCloseTo(score, 6);
  }

  it('gives the midterm questions out of 30 next to the weight of 25', () => {
    const component = comp('mid', { weight: 25 });
    const items = [item('m1', 'mid', 12, { position: 0 }), item('m2', 'mid', 10, { position: 1 }), item('m3', 'mid', 8, { position: 2 })];
    const input: ComponentScoreInput = { component, items, marks: { m1: 10, m2: 8, m3: 7 }, adjustments: [], audience: 'student' };
    expect(computeComponentMarks(input)).toEqual({ earned: 25, outOf: 30, points: 0 });
    expectWeightsTo(input);
  });

  it('adds bonus items to a sum and keeps the out of on the regular items', () => {
    const component = comp('final', { weight: 40, capAtWeight: false });
    const items = [item('f1', 'final', 20, { position: 0 }), item('f2', 'final', 25, { position: 1 }), item('grace', 'final', 2, { position: 2, kind: 'bonus' })];
    const input: ComponentScoreInput = { component, items, marks: { f1: 15, f2: 20, grace: 2 }, adjustments: [], audience: 'student' };
    expect(computeComponentMarks(input)).toEqual({ earned: 37, outOf: 45, points: 0 });
    expectWeightsTo(input);
  });

  it('keeps the best N quizzes out of N times the max', () => {
    const component = comp('quiz', { weight: 15, aggregation: 'best_n', bestN: 3 });
    const items = [1, 2, 3, 4].map((n) => item(`q${n}`, 'quiz', 20, { position: n }));
    const input: ComponentScoreInput = { component, items, marks: { q1: 18, q2: 16, q3: 12, q4: 19 }, adjustments: [], audience: 'student' };
    expect(computeComponentMarks(input)).toEqual({ earned: 53, outOf: 60, points: 0 });
    expectWeightsTo(input);
  });

  it('counts only published quizzes for a student and still divides by N', () => {
    const component = comp('quiz', { weight: 15, aggregation: 'best_n', bestN: 3 });
    const items = [1, 2, 3, 4].map((n) => item(`q${n}`, 'quiz', 20, { position: n, published: n <= 2 }));
    const input: ComponentScoreInput = { component, items, marks: { q1: 18, q2: 16, q3: 20 }, adjustments: [], audience: 'student' };
    expect(computeComponentMarks(input)).toEqual({ earned: 34, outOf: 60, points: 0 });
    expectWeightsTo(input);
  });

  it('adds visible points as marks and leaves hidden ones out for students', () => {
    const component = comp('quiz', { weight: 15, aggregation: 'best_n', bestN: 3 });
    const items = [1, 2, 3, 4].map((n) => item(`q${n}`, 'quiz', 20, { position: n }));
    const adjustments = [adj('a', 0.5, { componentId: 'quiz' }), adj('b', 3, { componentId: 'quiz', visibleToStudent: false }), adj('c', 1)];
    const input: ComponentScoreInput = { component, items, marks: { q1: 18, q2: 16, q3: 12, q4: 19 }, adjustments, audience: 'student' };
    expect(computeComponentMarks(input)).toEqual({ earned: 53.5, outOf: 60, points: 0.5 });
    expectWeightsTo(input);
    expect(computeComponentMarks({ ...input, audience: 'staff' })).toEqual({ earned: 56.5, outOf: 60, points: 3.5 });
  });

  it('turns an average with mixed max marks into the same share of the total', () => {
    const component = comp('lab', { weight: 10, aggregation: 'average' });
    const items = [item('l1', 'lab', 10, { position: 0 }), item('l2', 'lab', 20, { position: 1 })];
    const input: ComponentScoreInput = { component, items, marks: { l1: 8, l2: 15 }, adjustments: [], audience: 'student' };
    expect(computeComponentMarks(input)).toEqual({ earned: 23.25, outOf: 30, points: 0 }); // (0.8 + 0.75) * 15
    expectWeightsTo(input);
  });

  it('is null without regular items', () => {
    const component = comp('extra', { weight: 5 });
    const items = [item('x', 'extra', 2, { kind: 'bonus' })];
    expect(computeComponentMarks({ component, items, marks: { x: 2 }, adjustments: [], audience: 'student' })).toBeNull();
  });
});
