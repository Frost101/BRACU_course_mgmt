'use client';

import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from './cn';
import { TH } from './table';
import type { SortState } from './use-table-sort';

export type SortHeaderProps<K extends string> = {
  label: ReactNode;
  sortKey: K;
  sort: SortState<K>;
  onSort: (key: K) => void;
  align?: 'left' | 'right';
  className?: string;
};

/** A column header cell (th) with a button that sorts by `sortKey`. Use inside THead > TR. */
export function SortHeader<K extends string>({ label, sortKey, sort, onSort, align = 'left', className }: SortHeaderProps<K>) {
  const active = sort.key === sortKey;
  const Icon = !active ? ChevronsUpDown : sort.direction === 'asc' ? ArrowUp : ArrowDown;
  return (
    <TH
      aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={cn(align === 'right' && 'text-right', className)}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={cn(
          '-mx-1.5 inline-flex h-7 items-center gap-1 rounded-md px-1.5 tracking-wide uppercase transition-colors duration-150 hover:bg-surface-2 hover:text-fg',
          active && 'text-fg',
          align === 'right' && 'flex-row-reverse',
        )}
      >
        {label}
        <Icon aria-hidden="true" className={cn('size-3.5 shrink-0', !active && 'opacity-50')} />
      </button>
    </TH>
  );
}
