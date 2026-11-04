import { describe, expect, it } from 'vitest';
import { COURSE_TEMPLATES } from './templates';

function template(id: string) {
  const found = COURSE_TEMPLATES.find((t) => t.id === id);
  if (!found) throw new Error(`missing template ${id}`);
  return found;
}

describe('COURSE_TEMPLATES', () => {
  it('lists the three templates', () => {
    expect(COURSE_TEMPLATES.map((t) => t.id)).toEqual(['bracu-theory', 'simple', 'blank']);
  });

  it('bracu-theory weights add to 100 and the Final has no cap', () => {
    const { components } = template('bracu-theory').snapshot;
    expect(components.reduce((acc, c) => acc + c.weight, 0)).toBe(100);
    expect(components.map((c) => [c.name, c.weight, c.aggregation, c.bestN, c.decimals, c.capAtWeight])).toEqual([
      ['Quiz', 15, 'best_n', 3, null, true],
      ['Assignment', 5, 'sum', null, 2, true],
      ['Project', 15, 'sum', null, null, true],
      ['Midterm', 25, 'sum', null, 2, true],
      ['Final', 40, 'sum', null, 2, false],
    ]);
  });

  it('bracu-theory items match the sheet', () => {
    const { items } = template('bracu-theory').snapshot;
    const of = (componentKey: string) => items.filter((i) => i.componentKey === componentKey).map((i) => [i.name, i.maxMarks, i.coTag, i.kind]);
    expect(of('quiz')).toEqual([['Quiz 1', 20, 'CO1', 'regular'], ['Quiz 2', 20, 'CO2', 'regular'], ['Quiz 3', 20, 'CO3', 'regular'], ['Quiz 4', 20, 'CO4', 'regular']]);
    expect(of('assignment')).toEqual([['Assignment 1', 10, 'CO1', 'regular'], ['Assignment 2', 10, 'CO2', 'regular']]);
    expect(of('project')).toEqual([['SRS & Version Control', 2, null, 'regular'], ['MVC', 3, 'CO3', 'regular'], ['Showcase & Viva', 10, 'CO6', 'regular']]);
    expect(of('midterm')).toEqual([['Q1', 12, null, 'regular'], ['Q2', 10, null, 'regular'], ['Q3', 8, null, 'regular']]);
    expect(of('final')).toEqual([['Q1', 13, null, 'regular'], ['Q2', 20, null, 'regular'], ['Q3', 12, null, 'regular'], ['Grace', 2, null, 'bonus']]);
  });

  it('simple weights add to 100', () => {
    const { components, items } = template('simple').snapshot;
    expect(components.reduce((acc, c) => acc + c.weight, 0)).toBe(100);
    expect(components.every((c) => c.decimals === 2 && c.capAtWeight)).toBe(true);
    expect(items.filter((i) => i.componentKey === 'quiz').map((i) => i.maxMarks)).toEqual([10, 10, 10, 10]);
    expect(items.filter((i) => i.componentKey === 'midterm').map((i) => i.maxMarks)).toEqual([30]);
    expect(items.filter((i) => i.componentKey === 'final').map((i) => i.maxMarks)).toEqual([50]);
  });

  it('blank has nothing', () => {
    expect(template('blank').snapshot).toEqual({ components: [], items: [] });
  });

  it('uses unique snapshot-local keys, unpublished items and valid references', () => {
    for (const t of COURSE_TEMPLATES) {
      const { components, items } = t.snapshot;
      const componentKeys = new Set(components.map((c) => c.key));
      expect(componentKeys.size).toBe(components.length);
      expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
      expect(items.every((i) => componentKeys.has(i.componentKey) && !i.published && i.date === null)).toBe(true);
    }
  });
});
