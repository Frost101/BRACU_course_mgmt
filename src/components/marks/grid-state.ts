// State of the marks grid as plain data: committed marks, text being typed, and cell errors.
import type { GridMark } from './types';

type ByStudent<T> = Readonly<Record<string, Readonly<Record<string, T>>>>;

export type GridState = {
  /** Committed marks, by enrollment then item. A blank cell has no entry. */
  marks: ByStudent<number>;
  /** Text shown in a cell while it differs from the formatted mark (typing, invalid input). */
  drafts: ByStudent<string>;
  errors: ByStudent<string>;
};

export type GridAction =
  | {
      type: 'edit';
      enrollmentId: string;
      itemId: string;
      text: string | null;
      value: number | null | 'keep';
      error: string | null;
    }
  | { type: 'apply'; cells: Array<{ enrollmentId: string; itemId: string; value: number | null }> }
  | { type: 'blur'; enrollmentId: string; itemId: string }
  | { type: 'fail'; failures: Array<{ enrollmentId: string; itemId: string; error: string }> };

export function initialGridState(marks: readonly GridMark[]): GridState {
  const byStudent: Record<string, Record<string, number>> = {};
  for (const mark of marks) {
    const row = byStudent[mark.enrollmentId] ?? {};
    row[mark.itemId] = mark.score;
    byStudent[mark.enrollmentId] = row;
  }
  return { marks: byStudent, drafts: {}, errors: {} };
}

/** Sets or removes one entry. Returns the same object when nothing changes, so memoized rows stay put. */
export function putCell<T>(
  table: ByStudent<T>,
  enrollmentId: string,
  itemId: string,
  value: T | undefined,
): ByStudent<T> {
  const row = table[enrollmentId];
  if (value === undefined) {
    if (!row || !(itemId in row)) return table;
    const nextRow = { ...row };
    delete nextRow[itemId];
    const next = { ...table };
    if (Object.keys(nextRow).length === 0) delete next[enrollmentId];
    else next[enrollmentId] = nextRow;
    return next;
  }
  if (row?.[itemId] === value) return table;
  return { ...table, [enrollmentId]: { ...row, [itemId]: value } };
}

export function gridReducer(state: GridState, action: GridAction): GridState {
  switch (action.type) {
    case 'edit': {
      const { enrollmentId, itemId } = action;
      const marks =
        action.value === 'keep' ? state.marks : putCell(state.marks, enrollmentId, itemId, action.value ?? undefined);
      const drafts = putCell(state.drafts, enrollmentId, itemId, action.text ?? undefined);
      const errors = putCell(state.errors, enrollmentId, itemId, action.error ?? undefined);
      return marks === state.marks && drafts === state.drafts && errors === state.errors
        ? state
        : { marks, drafts, errors };
    }
    case 'apply': {
      let { marks, drafts, errors } = state;
      for (const cell of action.cells) {
        marks = putCell(marks, cell.enrollmentId, cell.itemId, cell.value ?? undefined);
        drafts = putCell(drafts, cell.enrollmentId, cell.itemId, undefined);
        errors = putCell(errors, cell.enrollmentId, cell.itemId, undefined);
      }
      return { marks, drafts, errors };
    }
    case 'blur': {
      // A draft with an error stays so the teacher can see what was typed.
      if (state.errors[action.enrollmentId]?.[action.itemId] !== undefined) return state;
      const drafts = putCell(state.drafts, action.enrollmentId, action.itemId, undefined);
      return drafts === state.drafts ? state : { ...state, drafts };
    }
    case 'fail': {
      let errors = state.errors;
      for (const failure of action.failures)
        errors = putCell(errors, failure.enrollmentId, failure.itemId, failure.error);
      return errors === state.errors ? state : { ...state, errors };
    }
  }
}

export function errorCount(errors: ByStudent<string>): number {
  let total = 0;
  for (const row of Object.values(errors)) total += Object.keys(row).length;
  return total;
}
