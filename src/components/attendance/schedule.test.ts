import { describe, expect, it } from 'vitest';
import { isLecLabel, lecLabel, lecLabels, planSchedule, suggestLecLabel, type LabelledSession } from './schedule';

const session = (id: string, date: string, label: string, position: number): LabelledSession => ({ id, date, label, position });

describe('lecLabels', () => {
  it('numbers Lec sessions in date order, whatever their current numbers', () => {
    const labels = lecLabels([
      session('a', '2026-10-04', 'Lec-1', 1),
      session('b', '2026-10-11', 'Lec-2', 2),
      session('c', '2026-10-01', 'Lec-3', 3),
    ]);
    expect(labels.get('c')).toBe('Lec-1');
    expect(labels.get('a')).toBe('Lec-2');
    expect(labels.get('b')).toBe('Lec-3');
  });

  it('breaks date ties by position, then id', () => {
    const labels = lecLabels([
      session('z', '2026-10-04', 'Lec-9', 1),
      session('y', '2026-10-04', 'Lec-8', 2),
      session('b', '2026-10-05', 'lec-1', 3),
      session('a', '2026-10-05', 'LEC-2', 3),
    ]);
    expect([labels.get('z'), labels.get('y'), labels.get('a'), labels.get('b')]).toEqual(['Lec-1', 'Lec-2', 'Lec-3', 'Lec-4']);
  });

  it('leaves other labels alone and gives them no number', () => {
    const labels = lecLabels([
      session('a', '2026-10-04', 'Lab 1', 1),
      session('b', '2026-10-05', 'Lec-7', 2),
      session('c', '2026-10-06', 'Quiz review', 3),
      session('d', '2026-10-07', 'Lec-2', 4),
    ]);
    expect(labels.has('a')).toBe(false);
    expect(labels.has('c')).toBe(false);
    expect(labels.get('b')).toBe('Lec-1');
    expect(labels.get('d')).toBe('Lec-2');
  });

  it('returns an empty map when there are no Lec sessions', () => {
    expect(lecLabels([]).size).toBe(0);
    expect(lecLabels([session('a', '2026-10-04', 'Lab 1', 1)]).size).toBe(0);
  });
});

describe('suggestLecLabel', () => {
  const existing = [session('a', '2026-10-04', 'Lec-1', 1), session('b', '2026-10-11', 'Lec-2', 2)];

  it('continues the count for a later date', () => {
    expect(suggestLecLabel(existing, '2026-10-18')).toBe('Lec-3');
    expect(suggestLecLabel([], '2026-10-18')).toBe('Lec-1');
  });

  it('slots a past date in by date', () => {
    expect(suggestLecLabel(existing, '2026-09-27')).toBe('Lec-1');
    expect(suggestLecLabel(existing, '2026-10-08')).toBe('Lec-2');
  });

  it('puts a new class after an existing one on the same date', () => {
    expect(suggestLecLabel(existing, '2026-10-04')).toBe('Lec-2');
  });

  it('ignores sessions that are not Lec classes', () => {
    expect(suggestLecLabel([session('a', '2026-10-04', 'Lab 1', 1)], '2026-10-11')).toBe('Lec-1');
  });
});

describe('isLecLabel', () => {
  it('matches Lec-N in any case and nothing else', () => {
    expect(isLecLabel('Lec-12')).toBe(true);
    expect(isLecLabel(' lec-3 ')).toBe(true);
    expect(isLecLabel('Lec 3')).toBe(false);
    expect(isLecLabel('Lec-3 review')).toBe(false);
    expect(lecLabel(7)).toBe('Lec-7');
  });
});

describe('planSchedule', () => {
  // 2026-10-04 is a Sunday.
  it('picks the chosen weekdays in order and labels them', () => {
    const plan = planSchedule({ startDate: '2026-10-04', weekdays: [0, 2], count: 4, existing: [session('x', '2026-09-01', 'Lec-1', 1), session('y', '2026-09-02', 'Lec-2', 2), session('w', '2026-09-03', 'Lec-3', 3), session('v', '2026-09-04', 'Lec-4', 4)] });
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
      existing: [session('x', '2026-10-04', 'Lec-1', 1)],
    });
    expect(plan.classes).toEqual([
      { date: '2026-10-11', label: 'Lec-2' },
      { date: '2026-10-18', label: 'Lec-3' },
    ]);
    expect(plan.skipped).toEqual(['2026-10-04']);
  });

  it('numbers new classes by date among the existing ones', () => {
    const plan = planSchedule({
      startDate: '2026-10-04',
      weekdays: [0],
      count: 2,
      existing: [session('x', '2026-10-06', 'Lec-1', 1), session('y', '2026-10-20', 'Lec-2', 2)],
    });
    expect(plan.classes).toEqual([
      { date: '2026-10-04', label: 'Lec-1' },
      { date: '2026-10-11', label: 'Lec-3' },
    ]);
  });

  it('returns nothing without weekdays or count', () => {
    expect(planSchedule({ startDate: '2026-10-04', weekdays: [], count: 3, existing: [] }).classes).toEqual([]);
    expect(planSchedule({ startDate: '2026-10-04', weekdays: [1], count: 0, existing: [] }).classes).toEqual([]);
  });

  it('crosses a month boundary', () => {
    const plan = planSchedule({ startDate: '2026-10-29', weekdays: [4], count: 2, existing: [] });
    expect(plan.classes.map((c) => c.date)).toEqual(['2026-10-29', '2026-11-05']);
  });
});
