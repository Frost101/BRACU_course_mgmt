'use client';

import { useCallback, useMemo, useState } from 'react';

export type SortDirection = 'asc' | 'desc';
export type SortValue = string | number | null | undefined;
export type SortState<K extends string> = { key: K | null; direction: SortDirection };

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function compareValues(a: SortValue, b: SortValue): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return collator.compare(String(a), String(b));
}

/**
 * Sorts rows by one accessor at a time. Blank values (null, undefined, empty text) always go last.
 * Pass accessors as a stable object (module constant or useMemo) so sorting is not redone on every render.
 */
export function useTableSort<T, K extends string>(
  rows: ReadonlyArray<T>,
  accessors: Readonly<Record<K, (row: T) => SortValue>>,
  initial: SortState<NoInfer<K>> = { key: null, direction: 'asc' },
): { rows: T[]; sort: SortState<K>; onSort: (key: K) => void } {
  const [sort, setSort] = useState<SortState<K>>(initial);

  const onSort = useCallback((key: K) => {
    setSort((current) =>
      current.key === key ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' } : { key, direction: 'asc' },
    );
  }, []);

  const sorted = useMemo(() => {
    const { key, direction } = sort;
    if (key === null) return [...rows];
    const read = accessors[key];
    const factor = direction === 'asc' ? 1 : -1;
    const isBlank = (value: SortValue) => value === null || value === undefined || value === '';
    return rows
      .map((row, index) => ({ row, index, value: read(row) }))
      .sort((a, b) => {
        const blankA = isBlank(a.value);
        const blankB = isBlank(b.value);
        if (blankA || blankB) return blankA === blankB ? a.index - b.index : blankA ? 1 : -1;
        return factor * compareValues(a.value, b.value) || a.index - b.index;
      })
      .map((entry) => entry.row);
  }, [rows, accessors, sort]);

  return { rows: sorted, sort, onSort };
}
