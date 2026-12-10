import { describe, expect, it } from 'vitest';
import { componentMarksEmail, type ComponentMarksSource } from './component-marks';

const midterm: ComponentMarksSource = {
  name: 'Midterm',
  weight: 25,
  score: 20.83,
  aggregation: 'sum',
  bestN: null,
  raw: { earned: 25, outOf: 30, points: 0 },
  items: [
    { name: 'Q1', maxMarks: 12, kind: 'regular', score: 10 },
    { name: 'Q2', maxMarks: 10, kind: 'regular', score: 8 },
    { name: 'Q3', maxMarks: 8, kind: 'regular', score: 7 },
  ],
};

describe('componentMarksEmail', () => {
  it('lists every question, then the total out of 30 and the weighted score out of 25', () => {
    expect(componentMarksEmail(midterm)).toEqual({
      itemName: 'Midterm',
      score: 25,
      max: 30,
      breakdown: {
        items: [
          { item: 'Q1', score: 10, max: 12 },
          { item: 'Q2', score: 8, max: 10 },
          { item: 'Q3', score: 7, max: 8 },
        ],
        points: 0,
        total: { label: 'Total', score: 25, max: 30 },
        weighted: { score: 20.83, max: 25 },
      },
    });
  });

  it('names the best N in the total and keeps blank regular items', () => {
    const quiz: ComponentMarksSource = {
      name: 'Quiz',
      weight: 15,
      score: 11,
      aggregation: 'best_n',
      bestN: 3,
      raw: { earned: 44, outOf: 60, points: 0.5 },
      items: [
        { name: 'Quiz 1', maxMarks: 20, kind: 'regular', score: 15 },
        { name: 'Quiz 2', maxMarks: 20, kind: 'regular', score: null },
      ],
    };
    const email = componentMarksEmail(quiz);
    expect(email.breakdown.total).toEqual({ label: 'Total (best 3)', score: 44, max: 60 });
    expect(email.breakdown.points).toBe(0.5);
    expect(email.breakdown.items.map((i) => i.score)).toEqual([15, null]);
  });

  it('shows a bonus item only when the student has a mark on it', () => {
    const final: ComponentMarksSource = {
      ...midterm,
      items: [...midterm.items, { name: 'Grace', maxMarks: 2, kind: 'bonus', score: null }],
    };
    expect(componentMarksEmail(final).breakdown.items.map((i) => i.item)).toEqual(['Q1', 'Q2', 'Q3']);
    const graced = { ...final, items: [...midterm.items, { name: 'Grace', maxMarks: 2, kind: 'bonus' as const, score: 2 }] };
    expect(componentMarksEmail(graced).breakdown.items.map((i) => i.item)).toEqual(['Q1', 'Q2', 'Q3', 'Grace']);
  });

  it('leaves out the weighted line when the component is out of its weight', () => {
    const project = { ...midterm, name: 'Project', weight: 15, score: 13, raw: { earned: 13, outOf: 15, points: 0 } };
    expect(componentMarksEmail(project).breakdown.weighted).toBeNull();
  });

  it('falls back to the weighted score without regular items', () => {
    const extra = { ...midterm, raw: null, score: 2, weight: 5, items: [{ name: 'Extra', maxMarks: 2, kind: 'bonus' as const, score: 2 }] };
    expect(componentMarksEmail(extra)).toMatchObject({ score: 2, max: 5, breakdown: { total: null, weighted: { score: 2, max: 5 } } });
  });
});
