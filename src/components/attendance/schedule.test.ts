import { describe, expect, it } from 'vitest';
import { lecLabel, nextLecNumber, planSchedule } from './schedule';

describe('nextLecNumber', () => {
  it('is the count plus one for a clean list', () => {
    expect(nextLecNumber([])).toBe(1);
    expect(nextLecNumber(['Lec-1', 'Lec-2', 'Lec-3'])).toBe(4);
  });

  it('never repeats a number after a deletion', () => {
    expect(nextLecNumber(['Lec-1', 'Lec-3'])).toBe(4);
  });

  it('ignores labels that are not Lec-N', () => {
    expect(nextLecNumber(['Lab 1', 'Quiz review'])).toBe(3);
    expect(lecLabel(7)).toBe('Lec-7');
  });
});

describe('planSchedule', () => {
  // 2026-10-04 is a Sunday.
  it('picks the chosen weekdays in order and labels them', () => {
    const plan = planSchedule({ startDate: '2026-10-04', weekdays: [0, 2], count: 4, existingDates: [], firstNumber: 5 });
    expect(plan.classes).toEqual([
      { date: '2026-10-04', label: 'Lec-5' },
      { date: '2026-10-06', label: 'Lec-6' },
      { date: '2026-10-11', label: 'Lec-7' },
      { date: '2026-10-13', label: 'Lec-8' },
    ]);
    expect(plan.skipped).toEqual([]);
  });

  it('skips dates that already have a class and keeps counting', () => {
    const plan = planSchedule({
      startDate: '2026-10-04',
      weekdays: [0],
      count: 2,
      existingDates: ['2026-10-04'],
      firstNumber: 1,
    });
    expect(plan.classes.map((c) => c.date)).toEqual(['2026-10-11', '2026-10-18']);
    expect(plan.skipped).toEqual(['2026-10-04']);
  });

  it('returns nothing without weekdays or count', () => {
    expect(planSchedule({ startDate: '2026-10-04', weekdays: [], count: 3, existingDates: [], firstNumber: 1 }).classes).toEqual([]);
    expect(planSchedule({ startDate: '2026-10-04', weekdays: [1], count: 0, existingDates: [], firstNumber: 1 }).classes).toEqual([]);
  });

  it('crosses a month boundary', () => {
    const plan = planSchedule({ startDate: '2026-10-29', weekdays: [4], count: 2, existingDates: [], firstNumber: 1 });
    expect(plan.classes.map((c) => c.date)).toEqual(['2026-10-29', '2026-11-05']);
  });
});
