'use client';

import { memo, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import { fmt } from '@/lib/format';
import type { ColumnStat, GridPos } from './grid-logic';
import type { GridItem, GridStudent } from './types';

export type CellHandlers = {
  register: (row: number, col: number, element: HTMLInputElement | null) => void;
  onFocusCell: (enrollmentId: string, item: GridItem) => void;
  onBlurCell: (enrollmentId: string, itemId: string) => void;
  onChangeCell: (enrollmentId: string, item: GridItem, text: string) => void;
  onKeyCell: (event: KeyboardEvent<HTMLInputElement>, pos: GridPos, enrollmentId: string, item: GridItem) => void;
  onPasteCell: (event: ClipboardEvent<HTMLInputElement>, pos: GridPos) => void;
};

// Column widths: Sl 40, ID 104. The name column sticks at 144 from the left on wider screens.
const STICKY_SL = 'hidden sm:table-cell sm:sticky sm:left-0';
const STICKY_ID = 'hidden sm:table-cell sm:sticky sm:left-10';
const STICKY_NAME = 'sticky left-0 sm:left-[144px]';

const headCell =
  'sticky top-0 z-20 border-b border-line bg-canvas-subtle px-3 py-2 text-left align-bottom text-xs font-semibold tracking-wide text-fg-muted uppercase';

type HeaderProps = {
  items: GridItem[];
  published: Readonly<Record<string, boolean>>;
  weight: number;
  renderMenu: ((item: GridItem) => ReactNode) | null;
};

export function GridHead({ items, published, weight, renderMenu }: HeaderProps) {
  return (
    <thead>
      <tr>
        <th scope="col" className={cn(headCell, STICKY_SL, 'z-30 w-10 min-w-10 px-2 text-right')}>
          Sl
        </th>
        <th scope="col" className={cn(headCell, STICKY_ID, 'z-30 w-[104px] min-w-[104px]')}>
          ID
        </th>
        <th scope="col" className={cn(headCell, STICKY_NAME, 'z-30 min-w-32 sm:min-w-48 sm:border-r')}>
          Name
        </th>
        {items.map((item) => (
          <th key={item.id} scope="col" className={cn(headCell, 'min-w-32 normal-case')}>
            <div className="flex items-start justify-between gap-1">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    role="img"
                    aria-label={published[item.id] ? 'Published' : 'Not published'}
                    title={published[item.id] ? 'Published to students' : 'Not published'}
                    className={cn(
                      'size-2 shrink-0 rounded-full',
                      published[item.id] ? 'bg-accent' : 'border border-line-strong bg-surface',
                    )}
                  />
                  <span className="max-w-28 truncate text-[13px] tracking-normal text-fg" title={item.name}>
                    {item.name}
                  </span>
                </div>
                <div className="tnum mt-0.5 text-[11px] font-normal tracking-normal text-fg-muted">
                  out of {fmt(item.maxMarks)}
                  {item.kind === 'bonus' ? ', bonus' : ''}
                </div>
              </div>
              {renderMenu ? renderMenu(item) : null}
            </div>
          </th>
        ))}
        <th scope="col" className={cn(headCell, 'min-w-24 text-right')}>
          <div className="text-[13px] tracking-normal text-fg normal-case">Score</div>
          <div className="tnum mt-0.5 text-[11px] font-normal tracking-normal text-fg-muted normal-case">
            out of {fmt(weight)}
          </div>
        </th>
      </tr>
    </thead>
  );
}

type RowProps = {
  student: GridStudent;
  /** Row among the active students, or -1 for a withdrawn student. */
  rowIndex: number;
  items: GridItem[];
  marks: Readonly<Record<string, number>> | undefined;
  drafts: Readonly<Record<string, string>> | undefined;
  errors: Readonly<Record<string, string>> | undefined;
  score: number;
  scoreDecimals: number;
  editable: boolean;
  handlers: CellHandlers;
  position: number;
};

function RowImpl({
  student,
  rowIndex,
  items,
  marks,
  drafts,
  errors,
  score,
  scoreDecimals,
  editable,
  handlers,
  position,
}: RowProps) {
  const muted = student.withdrawn;
  const base = muted ? 'bg-canvas-subtle text-fg-muted' : 'bg-surface text-fg';
  return (
    <tr className="group/row">
      <td className={cn('z-10 border-b border-line px-2 text-right text-[13px] text-fg-muted tnum', STICKY_SL, base)}>
        {student.serial ?? position}
      </td>
      <td className={cn('z-10 border-b border-line px-3 font-mono text-[13px]', STICKY_ID, base)}>
        {student.studentCode}
      </td>
      <td className={cn('z-10 border-b border-line px-3 sm:border-r', STICKY_NAME, base)}>
        <div className="flex items-center gap-2">
          <div className="min-w-0">
            <span className="block max-w-28 truncate text-sm sm:max-w-44" title={student.name}>
              {student.name}
            </span>
            <span className="block font-mono text-[11px] text-fg-muted sm:hidden">
              {student.studentCode}
              {muted ? ', withdrawn' : ''}
            </span>
          </div>
          {muted ? (
            <span className="hidden rounded-full bg-surface-2 px-2 text-[11px] leading-5 text-fg-muted sm:inline">
              Withdrawn
            </span>
          ) : null}
        </div>
      </td>
      {items.map((item, col) => {
        const committed = marks?.[item.id];
        const error = errors?.[item.id];
        const text = drafts?.[item.id] ?? (committed === undefined ? '' : fmt(committed));
        if (!editable || muted) {
          return (
            <td
              key={item.id}
              className={cn(
                'tnum border-b border-line px-3 text-right text-sm',
                muted ? 'bg-canvas-subtle text-fg-muted' : 'text-fg',
              )}
            >
              {text === '' ? <span className="text-fg-faint">-</span> : text}
            </td>
          );
        }
        const pos = { row: rowIndex, col };
        return (
          <td key={item.id} className="border-b border-line p-0">
            <input
              ref={(element) => handlers.register(rowIndex, col, element)}
              type="text"
              inputMode="decimal"
              enterKeyHint="next"
              autoComplete="off"
              spellCheck={false}
              value={text}
              aria-label={`${student.name}, ${item.name}`}
              aria-invalid={error ? true : undefined}
              title={error}
              onFocus={(event) => {
                event.currentTarget.select();
                handlers.onFocusCell(student.enrollmentId, item);
              }}
              onBlur={() => handlers.onBlurCell(student.enrollmentId, item.id)}
              onChange={(event) => handlers.onChangeCell(student.enrollmentId, item, event.target.value)}
              onKeyDown={(event) => handlers.onKeyCell(event, pos, student.enrollmentId, item)}
              onPaste={(event) => handlers.onPasteCell(event, pos)}
              className={cn(
                'tnum block h-10 w-full px-3 text-right text-sm caret-primary',
                'transition-colors duration-100 focus-visible:outline-2 focus-visible:-outline-offset-2',
                error
                  ? 'bg-danger-soft text-danger ring-2 ring-danger ring-inset focus-visible:outline-danger'
                  : 'bg-transparent text-fg hover:bg-primary-soft focus:bg-primary-soft focus-visible:outline-ring',
              )}
            />
          </td>
        );
      })}
      <td
        className={cn(
          'tnum border-b border-line px-3 text-right text-sm font-semibold',
          muted ? 'bg-canvas-subtle text-fg-muted' : 'bg-canvas-subtle text-fg',
        )}
      >
        {fmt(score, Math.max(scoreDecimals, 2))}
      </td>
    </tr>
  );
}

export const GridRow = memo(RowImpl);

type FooterProps = {
  items: GridItem[];
  averages: Readonly<Record<string, ColumnStat>>;
  scoreStat: { avg: number | null; min: number | null; max: number | null };
  activeCount: number;
};

const footCell = 'sticky bottom-0 z-20 border-t border-line-strong bg-canvas-subtle px-3 py-2 align-top';

function StatLines({ avg, min, max }: { avg: number | null; min: number | null; max: number | null }) {
  if (avg === null) return <div className="tnum text-sm font-semibold text-fg-faint">-</div>;
  return (
    <>
      <div className="tnum text-sm font-semibold text-fg">{fmt(avg)}</div>
      <div className="tnum text-[11px] whitespace-nowrap text-fg-muted">
        {fmt(min ?? 0)} to {fmt(max ?? 0)}
      </div>
    </>
  );
}

export function GridFoot({ items, averages, scoreStat, activeCount }: FooterProps) {
  return (
    <tfoot>
      <tr>
        <td className={cn(footCell, 'z-30 hidden sm:table-cell sm:left-0')} />
        <td className={cn(footCell, 'z-30 hidden sm:table-cell sm:left-10')} />
        <td className={cn(footCell, 'z-30 left-0 sm:left-[144px] sm:border-r sm:border-line')}>
          <div className="text-[13px] font-semibold text-fg">Average</div>
          <div className="text-[11px] text-fg-muted">Lowest to highest</div>
          <div className="hidden text-[11px] text-fg-muted sm:block">Entered, active students</div>
        </td>
        {items.map((item) => {
          const stat = averages[item.id];
          return (
            <td key={item.id} className={cn(footCell, 'text-right')}>
              <StatLines avg={stat?.avg ?? null} min={stat?.min ?? null} max={stat?.max ?? null} />
              <div className="tnum text-[11px] text-fg-muted">
                {stat?.count ?? 0} of {activeCount}
              </div>
            </td>
          );
        })}
        <td className={cn(footCell, 'text-right')}>
          <StatLines avg={scoreStat.avg} min={scoreStat.min} max={scoreStat.max} />
          <div className="text-[11px] text-fg-muted">All active</div>
        </td>
      </tr>
    </tfoot>
  );
}
