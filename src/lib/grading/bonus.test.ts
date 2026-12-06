import { describe, expect, it } from 'vitest';
import { summarizeBonus } from './bonus';
import { adj, comp, item } from './fixtures';

describe('summarizeBonus', () => {
  const quiz = comp('quiz', { weight: 15, aggregation: 'best_n', bestN: 3 });
  const mid = comp('mid', { weight: 25, decimals: 2 });
  const items = [
    ...[1, 2, 3, 4].map((n) => item(`q${n}`, 'quiz', 20, { position: n })),
    item('m1', 'mid', 30, { position: 0 }),
  ];
  const marks = { q1: 16, q2: 18, q3: 14, q4: 10, m1: 24 };

  it('groups points by target and gives what they add to the course total', () => {
    const s = summarizeBonus({
      components: [quiz, mid],
      items,
      marks,
      adjustments: [
        adj('a', 1, { componentId: null }),
        adj('b', 2, { componentId: 'quiz' }),
        adj('c', 1, { componentId: 'quiz' }),
      ],
      audience: 'staff',
    });
    expect(s.targets).toEqual([
      { componentId: 'quiz', points: 3, effect: 0.75 },
      { componentId: null, points: 1, effect: 1 },
    ]);
    expect(s.points).toBe(4);
    expect(s.effect).toBe(1.75);
  });

  it('leaves out hidden entries for students', () => {
    const s = summarizeBonus({
      components: [quiz],
      items,
      marks,
      adjustments: [adj('a', 2, { componentId: 'quiz', visibleToStudent: false }), adj('b', 1, { componentId: null })],
      audience: 'student',
    });
    expect(s.targets).toEqual([{ componentId: null, points: 1, effect: 1 }]);
  });

  it('shows the effect after the cap', () => {
    const s = summarizeBonus({
      components: [quiz],
      items,
      marks: { q1: 20, q2: 20, q3: 20, q4: 20 },
      adjustments: [adj('a', 4, { componentId: 'quiz' })],
      audience: 'staff',
    });
    expect(s.targets[0]).toEqual({ componentId: 'quiz', points: 4, effect: 0 });
  });
});
