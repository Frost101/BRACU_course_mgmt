'use client';

import { useMemo, useState } from 'react';
import { cn } from '@/components/ui/cn';
import { GradeBadge } from '@/components/ui/grade-badge';
import { SearchInput } from '@/components/ui/search-input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SortHeader } from '@/components/ui/sort-header';
import { TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { useAction } from '@/components/ui/use-action';
import { useTableSort, type SortValue } from '@/components/ui/use-table-sort';
import { fmt, fmtPercent, fmtSigned } from '@/lib/format';
import { setSpecialGrade } from '@/server/actions/grades';
import type { SheetColumn, SheetFooter, SheetRow } from './sheet';

type StatusFilter = 'all' | 'active' | 'withdrawn';
type Special = 'I' | 'P' | null;

const HEAD = 'sticky top-0 z-10 bg-canvas-subtle';
const HEAD_LEFT = 'sticky top-0 z-20 bg-canvas-subtle';
const SL_CELL = 'hidden w-12 min-w-12 md:sticky md:left-0 md:table-cell';
const ID_CELL = 'hidden w-28 min-w-28 md:sticky md:left-12 md:table-cell';
const SELECT_CLASSES =
  'h-8 w-20 rounded-md border border-line-strong bg-surface px-2 text-[13px] text-fg transition-colors duration-150 ' +
  'hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50';
const NAME_CELL = 'sticky left-0 min-w-44 md:left-40 md:border-r md:border-line';

export type GradeSheetViewProps = {
  courseId: string;
  columns: SheetColumn[];
  rows: SheetRow[];
  footer: SheetFooter;
  /** Explains the no-bump rule. Null when rounding is off. */
  note: string | null;
  readOnly: boolean;
};

function matches(row: SheetRow, query: string): boolean {
  if (query === '') return true;
  return row.name.toLowerCase().includes(query) || row.studentCode.toLowerCase().includes(query);
}

export function GradeSheetView({ courseId, columns, rows, footer, note, readOnly }: GradeSheetViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');
  // A chosen value shows at once and is dropped when the save returns, when the page data is fresh.
  const [chosen, setChosen] = useState<Readonly<Record<string, Special>>>({});
  const save = useAction(setSpecialGrade);

  const counts = useMemo(() => {
    const active = rows.filter((row) => !row.withdrawn).length;
    return { all: rows.length, active, withdrawn: rows.length - active };
  }, [rows]);

  const needle = query.trim().toLowerCase();
  const visible = useMemo(
    () =>
      rows.filter(
        (row) => (filter === 'all' || (filter === 'active') !== row.withdrawn) && matches(row, needle),
      ),
    [rows, filter, needle],
  );

  const accessors = useMemo(() => {
    const map: Record<string, (row: SheetRow) => SortValue> = {
      sl: (row) => row.sl,
      code: (row) => row.studentCode,
      name: (row) => row.name,
      adjustment: (row) => row.adjustment,
      total: (row) => row.total,
      rounded: (row) => row.rounded,
      grade: (row) => (row.lettered ? row.rounded : null),
      suffix: (row) => row.suffix,
      points: (row) => row.gradePoints,
      attendance: (row) => row.attendance,
      special: (row) => row.specialGrade,
    };
    columns.forEach((column, index) => {
      map[`c:${column.id}`] = (row) => row.scores[index];
    });
    return map;
  }, [columns]);
  const { rows: sorted, sort, onSort } = useTableSort(visible, accessors, { key: 'sl', direction: 'asc' });

  async function choose(row: SheetRow, grade: Special) {
    setChosen((current) => ({ ...current, [row.enrollmentId]: grade }));
    await save.run({ courseId, enrollmentId: row.enrollmentId, grade });
    setChosen((current) => {
      const next = { ...current };
      delete next[row.enrollmentId];
      return next;
    });
  }

  const headProps = { sort, onSort };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search name or ID"
          aria-label="Search students"
          className="min-w-0 flex-1 basis-60 sm:max-w-sm"
        />
        <SegmentedControl<StatusFilter>
          aria-label="Filter by status"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `All ${counts.all}` },
            { value: 'active', label: `Active ${counts.active}` },
            { value: 'withdrawn', label: `Withdrawn ${counts.withdrawn}` },
          ]}
        />
      </div>

      <div className="max-h-[72vh] w-full overflow-auto rounded-xl border border-line bg-surface shadow-sm">
        <table className="w-full border-separate border-spacing-0 text-left text-sm">
          <THead>
            <TR>
              <SortHeader label="Sl" sortKey="sl" {...headProps} className={cn(HEAD_LEFT, SL_CELL)} />
              <SortHeader label="ID" sortKey="code" {...headProps} className={cn(HEAD_LEFT, ID_CELL)} />
              <SortHeader label="Name" sortKey="name" {...headProps} className={cn(HEAD_LEFT, NAME_CELL)} />
              {columns.map((column) => (
                <SortHeader
                  key={column.id}
                  label={column.heading}
                  sortKey={`c:${column.id}`}
                  {...headProps}
                  align="right"
                  className={HEAD}
                />
              ))}
              <SortHeader label="Adjustments" sortKey="adjustment" {...headProps} align="right" className={HEAD} />
              <SortHeader label="Total" sortKey="total" {...headProps} align="right" className={HEAD} />
              <SortHeader label="Rounded" sortKey="rounded" {...headProps} align="right" className={HEAD} />
              <SortHeader label="Grade" sortKey="grade" {...headProps} className={HEAD} />
              <SortHeader label="Suffix" sortKey="suffix" {...headProps} className={HEAD} />
              <SortHeader label="Points" sortKey="points" {...headProps} align="right" className={HEAD} />
              <SortHeader label="Attendance" sortKey="attendance" {...headProps} align="right" className={HEAD} />
              <SortHeader label="Special grade" sortKey="special" {...headProps} className={HEAD} />
            </TR>
          </THead>
          <TBody className="[&_td]:border-b [&_td]:border-line">
            {sorted.length === 0 ? (
              <TR>
                <TD colSpan={columns.length + 11} className="py-10 text-center text-fg-muted">
                  No students match.
                </TD>
              </TR>
            ) : (
              sorted.map((row) => {
                const muted = row.withdrawn;
                const stickyBg = 'bg-surface group-hover:bg-canvas-subtle';
                const special = row.enrollmentId in chosen ? (chosen[row.enrollmentId] ?? null) : row.specialGrade;
                return (
                  <TR key={row.enrollmentId} className={cn('group [&>td]:py-2', muted && '[&>td]:text-fg-muted')}>
                    <TD className={cn('tnum text-fg-muted', SL_CELL, stickyBg, 'z-[1]')}>{row.sl}</TD>
                    <TD className={cn('font-mono text-[13px]', ID_CELL, stickyBg, 'z-[1]')}>{row.studentCode}</TD>
                    <TD className={cn('font-medium', NAME_CELL, stickyBg, 'z-[1]', muted ? 'text-fg-muted' : 'text-fg')}>
                      {row.name}
                      <div className="font-mono text-[12px] font-normal text-fg-muted md:hidden">{row.studentCode}</div>
                    </TD>
                    {row.scores.map((score, index) => (
                      <TD key={columns[index]?.id ?? index} className="tnum text-right">
                        {fmt(score)}
                      </TD>
                    ))}
                    <TD className="tnum text-right">
                      {row.adjustment === 0 ? <span className="text-fg-faint">-</span> : fmtSigned(row.adjustment)}
                    </TD>
                    <TD className="tnum text-right font-medium">{fmt(row.totalShown)}</TD>
                    <TD className="tnum text-right">{fmt(row.rounded)}</TD>
                    <TD>
                      <GradeBadge letter={row.finalLetter} />
                    </TD>
                    <TD className="text-[13px] text-fg-muted">{row.suffix ?? ''}</TD>
                    <TD className="tnum text-right">{row.gradePoints === null ? '' : fmt(row.gradePoints, 2)}</TD>
                    <TD className={cn('tnum text-right', row.belowThreshold && !muted && 'font-medium text-danger')}>
                      {row.attendance === null ? <span className="text-fg-faint">-</span> : fmtPercent(row.attendance)}
                    </TD>
                    <TD>
                      <select
                        aria-label={`Special grade for ${row.name}`}
                        className={SELECT_CLASSES}
                        disabled={readOnly || row.withdrawn}
                        value={special ?? ''}
                        onChange={(event) => {
                          const value = event.target.value;
                          void choose(row, value === 'I' || value === 'P' ? value : null);
                        }}
                      >
                        <option value="">None</option>
                        <option value="I">I</option>
                        <option value="P">P</option>
                      </select>
                    </TD>
                  </TR>
                );
              })
            )}
          </TBody>
          <tfoot>
            <tr className="font-medium [&>td]:border-t [&>td]:border-line-strong [&>td]:bg-canvas-subtle">
              <TD className={cn(SL_CELL, 'z-[1]')} />
              <TD className={cn(ID_CELL, 'z-[1]')} />
              <TD className={cn(NAME_CELL, 'z-[1]')}>
                Class average
                <div className="text-[12px] font-normal text-fg-muted">{footer.activeCount} active</div>
              </TD>
              {footer.scores.map((score, index) => (
                <TD key={columns[index]?.id ?? index} className="tnum text-right">
                  {fmt(score)}
                </TD>
              ))}
              <TD className="tnum text-right">{footer.adjustment === null || footer.adjustment === 0 ? '' : fmtSigned(footer.adjustment)}</TD>
              <TD className="tnum text-right">{fmt(footer.total)}</TD>
              <TD className="tnum text-right">{fmt(footer.rounded)}</TD>
              <TD />
              <TD />
              <TD />
              <TD className="tnum text-right">{fmtPercent(footer.attendance)}</TD>
              <TD />
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="flex flex-col gap-1 text-[13px] text-fg-muted">
        <p>
          Showing {sorted.length} of {rows.length}. Total is cut to two decimals. Grades come from the rounded total.
        </p>
        {note ? <p>{note}</p> : null}
      </div>
    </div>
  );
}
