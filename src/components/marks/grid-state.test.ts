import { describe, expect, it } from 'vitest';
import { errorCount, gridReducer, initialGridState, putCell } from './grid-state';

describe('initialGridState', () => {
  it('groups marks by student', () => {
    const state = initialGridState([
      { itemId: 'q1', enrollmentId: 'a', score: 5 },
      { itemId: 'q2', enrollmentId: 'a', score: 6 },
      { itemId: 'q1', enrollmentId: 'b', score: 7 },
    ]);
    expect(state.marks).toEqual({ a: { q1: 5, q2: 6 }, b: { q1: 7 } });
  });
});

describe('putCell', () => {
  it('keeps identity when nothing changes', () => {
    const table = { a: { q1: 5 } };
    expect(putCell(table, 'a', 'q1', 5)).toBe(table);
    expect(putCell(table, 'a', 'q2', undefined)).toBe(table);
  });
  it('leaves other students untouched', () => {
    const table = { a: { q1: 5 }, b: { q1: 6 } };
    const next = putCell(table, 'a', 'q1', 9);
    expect(next.b).toBe(table.b);
    expect(next.a).toEqual({ q1: 9 });
  });
  it('drops empty rows', () => {
    expect(putCell({ a: { q1: 5 } }, 'a', 'q1', undefined)).toEqual({});
  });
});

describe('gridReducer', () => {
  const base = initialGridState([{ itemId: 'q1', enrollmentId: 'a', score: 5 }]);

  it('commits a valid edit and keeps the typed text', () => {
    const next = gridReducer(base, {
      type: 'edit',
      enrollmentId: 'a',
      itemId: 'q1',
      text: '7.',
      value: 7,
      error: null,
    });
    expect(next.marks.a?.q1).toBe(7);
    expect(next.drafts.a?.q1).toBe('7.');
  });
  it('keeps the committed mark for an invalid edit and records the error', () => {
    const next = gridReducer(base, {
      type: 'edit',
      enrollmentId: 'a',
      itemId: 'q1',
      text: '99',
      value: 'keep',
      error: 'The maximum is 20.',
    });
    expect(next.marks.a?.q1).toBe(5);
    expect(next.errors.a?.q1).toBe('The maximum is 20.');
    expect(errorCount(next.errors)).toBe(1);
  });
  it('clears a mark with a blank edit', () => {
    const next = gridReducer(base, {
      type: 'edit',
      enrollmentId: 'a',
      itemId: 'q1',
      text: '',
      value: null,
      error: null,
    });
    expect(next.marks.a?.q1).toBeUndefined();
  });
  it('blur removes a clean draft but keeps one with an error', () => {
    const typed = gridReducer(base, {
      type: 'edit',
      enrollmentId: 'a',
      itemId: 'q1',
      text: '7.',
      value: 7,
      error: null,
    });
    expect(gridReducer(typed, { type: 'blur', enrollmentId: 'a', itemId: 'q1' }).drafts).toEqual({});
    const bad = gridReducer(base, {
      type: 'edit',
      enrollmentId: 'a',
      itemId: 'q1',
      text: 'x',
      value: 'keep',
      error: 'Enter a number.',
    });
    expect(gridReducer(bad, { type: 'blur', enrollmentId: 'a', itemId: 'q1' })).toBe(bad);
  });
  it('apply sets many cells and clears their drafts and errors', () => {
    const bad = gridReducer(base, {
      type: 'edit',
      enrollmentId: 'a',
      itemId: 'q1',
      text: 'x',
      value: 'keep',
      error: 'Enter a number.',
    });
    const next = gridReducer(bad, {
      type: 'apply',
      cells: [
        { enrollmentId: 'a', itemId: 'q1', value: 3 },
        { enrollmentId: 'b', itemId: 'q1', value: 4 },
        { enrollmentId: 'b', itemId: 'q2', value: null },
      ],
    });
    expect(next.marks).toEqual({ a: { q1: 3 }, b: { q1: 4 } });
    expect(next.drafts).toEqual({});
    expect(next.errors).toEqual({});
  });
  it('fail records errors per cell', () => {
    const next = gridReducer(base, {
      type: 'fail',
      failures: [{ enrollmentId: 'a', itemId: 'q1', error: 'Withdrawn students cannot be edited.' }],
    });
    expect(next.errors.a?.q1).toBe('Withdrawn students cannot be edited.');
  });
});
