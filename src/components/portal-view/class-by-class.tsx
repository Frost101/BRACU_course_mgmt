'use client';

import { useMemo, useState, type CSSProperties } from 'react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/components/ui/cn';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StatusChip } from '@/components/ui/status-chip';
import { readableTextColor } from '@/lib/color';
import { dayLabel } from './helpers';
import {
  buildMonthGrids,
  buildMonthLists,
  classEntryFor,
  dayAccessibleName,
  dayDetailLines,
  findClassDay,
  gridsContain,
  legendCounts,
  NOT_MARKED_TEXT,
  PENDING_TEXT,
  UPCOMING_TEXT,
  type CalendarDay,
  type ClassEntry,
  type MonthGrid,
} from './attendance-days';
import type { StudentView } from '@/server/queries/student-view';

type ViewAttendance = NonNullable<StudentView['attendance']>;
type Mode = 'calendar' | 'list';

const WEEKDAY_HEADS = [
  { initial: 'S', name: 'Sunday' },
  { initial: 'M', name: 'Monday' },
  { initial: 'T', name: 'Tuesday' },
  { initial: 'W', name: 'Wednesday' },
  { initial: 'T', name: 'Thursday' },
  { initial: 'F', name: 'Friday' },
  { initial: 'S', name: 'Saturday' },
] as const;

const TILE_BASE =
  'relative flex aspect-square w-full min-w-0 items-center justify-center rounded-lg text-[13px] leading-none font-semibold tabular-nums';
const SUBTLE_RING = 'ring-1 ring-inset ring-fg/25';

/** Fill for one class on a tile. Marked uses the teacher's color; the others use theme tokens. */
function fillFor(entry: ClassEntry): string {
  if (entry.kind === 'marked' && entry.color !== null) return entry.color;
  if (entry.kind === 'unmarked') return 'var(--danger-soft)';
  return 'var(--surface-2)';
}

function tileStyle(day: CalendarDay): CSSProperties | undefined {
  const [first, second] = day.entries;
  if (!first) return undefined;
  if (second) {
    // Several classes: split fill, in order, left to right.
    const stops = day.entries.map((e, i) => {
      const from = (i / day.entries.length) * 100;
      const to = ((i + 1) / day.entries.length) * 100;
      return `${fillFor(e)} ${from}% ${to}%`;
    });
    return { backgroundImage: `linear-gradient(90deg, ${stops.join(', ')})` };
  }
  if (first.kind === 'marked') {
    return first.color !== null
      ? { backgroundColor: first.color, color: readableTextColor(first.color) }
      : undefined;
  }
  return undefined;
}

function tileClasses(day: CalendarDay, selected: boolean): string {
  const first = day.entries[0];
  const several = day.entries.length > 1;
  const anyUnmarked = day.entries.some((e) => e.kind === 'unmarked');
  const emphasis = selected || day.isToday;
  const plainMarked = !several && first?.kind === 'marked' && first.color !== null;
  return cn(
    TILE_BASE,
    'transition-shadow duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface focus-visible:outline-none',
    plainMarked && !emphasis && SUBTLE_RING,
    !several && first?.kind === 'marked' && first.color === null && 'bg-fg-muted text-surface',
    !several && first?.kind === 'unmarked' && 'border-2 border-danger bg-transparent text-fg',
    !several && first?.kind === 'upcoming' && 'border border-dashed border-line-strong bg-transparent text-fg',
    !several && first?.kind === 'pending' && 'bg-surface-2 font-medium text-fg-muted',
    several && 'text-fg',
    several && (anyUnmarked ? 'border-2 border-danger' : !emphasis && SUBTLE_RING),
    day.isToday && !selected && 'ring-2 ring-primary ring-offset-2 ring-offset-surface',
    selected && 'ring-2 ring-fg ring-offset-2 ring-offset-surface',
  );
}

function DayTile({ day, selected, onSelect }: { day: CalendarDay; selected: boolean; onSelect: () => void }) {
  if (day.entries.length === 0) {
    return (
      <div
        aria-hidden="true"
        className={cn(TILE_BASE, 'font-normal text-fg-faint', day.isToday && 'ring-2 ring-primary ring-offset-2 ring-offset-surface')}
      >
        {day.day}
      </div>
    );
  }
  const several = day.entries.length > 1;
  return (
    <button
      type="button"
      aria-label={dayAccessibleName(day)}
      aria-pressed={selected}
      title={dayAccessibleName(day)}
      onClick={onSelect}
      style={tileStyle(day)}
      className={tileClasses(day, selected)}
    >
      {several ? (
        <span className="rounded bg-surface/90 px-1 py-0.5 text-fg">{day.day}</span>
      ) : (
        day.day
      )}
      {several ? (
        <span
          aria-hidden="true"
          className="absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-on-primary"
        >
          {day.entries.length}
        </span>
      ) : null}
    </button>
  );
}

function MonthCalendar({ grid, selectedDate, onSelect }: { grid: MonthGrid; selectedDate: string | null; onSelect: (date: string) => void }) {
  return (
    <section aria-label={grid.title} className="min-w-0">
      <h4 className="mb-2 text-sm leading-5 font-semibold text-fg">{grid.title}</h4>
      <div aria-hidden="true" className="mb-1 grid grid-cols-7 gap-1">
        {WEEKDAY_HEADS.map((d, i) => (
          <span key={`${d.name}-${i}`} className="text-center text-[11px] leading-4 font-medium text-fg-muted">
            {d.initial}
          </span>
        ))}
      </div>
      <div className="flex flex-col gap-1">
        {grid.weeks.map((week, w) => (
          <div key={w} className="grid grid-cols-7 gap-1">
            {week.map((cell, c) =>
              cell === null ? (
                <div key={c} aria-hidden="true" />
              ) : (
                <DayTile key={cell.date} day={cell} selected={selectedDate === cell.date} onSelect={() => onSelect(cell.date)} />
              ),
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function ListChip({ entry }: { entry: ClassEntry }) {
  if (entry.kind === 'marked' && entry.color !== null && entry.code !== null) {
    return <StatusChip code={entry.code} label={entry.statusText} color={entry.color} size="sm" className={SUBTLE_RING} />;
  }
  if (entry.kind === 'marked') return <Badge tone="neutral">{entry.statusText}</Badge>;
  if (entry.kind === 'unmarked') return <Badge tone="danger">{NOT_MARKED_TEXT}</Badge>;
  if (entry.kind === 'pending') return <Badge tone="neutral">{PENDING_TEXT}</Badge>;
  return (
    <span className="inline-flex items-center rounded-full border border-dashed border-line-strong px-2.5 py-0.5 text-xs leading-5 font-medium text-fg-muted">
      {UPCOMING_TEXT}
    </span>
  );
}

function ClassList({ entries }: { entries: ClassEntry[] }) {
  const months = buildMonthLists(entries);
  return (
    <div className="flex flex-col gap-4">
      {months.map((month) => (
        <section key={month.key} aria-label={month.title}>
          <h4 className="text-sm leading-5 font-semibold text-fg">{month.title}</h4>
          <ul className="mt-1 divide-y divide-line">
            {month.entries.map((entry, index) => (
              <li key={`${entry.date}-${entry.label}-${index}`} className="flex items-center justify-between gap-3 py-2">
                <p className="min-w-0 text-[13px] leading-5 text-fg">
                  <span className="tnum font-medium">{dayLabel(entry.date)}</span>
                  <span className="text-fg-muted"> · {entry.label}</span>
                </p>
                <ListChip entry={entry} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Swatch({ color, className }: { color?: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      style={color ? { backgroundColor: color } : undefined}
      className={cn('size-3 shrink-0 rounded-[4px]', color && SUBTLE_RING, className)}
    />
  );
}

/**
 * The "Class by class" section: a calendar or a list of every counted class with the student's status.
 * `today` is computed on the server so the first render matches on the client.
 */
export function ClassByClass({ sessions, statuses, today }: { sessions: ViewAttendance['sessions']; statuses: ViewAttendance['statuses']; today: string | null }) {
  const [mode, setMode] = useState<Mode>('calendar');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const entries = useMemo(() => sessions.map((s) => classEntryFor(s, statuses, today)), [sessions, statuses, today]);
  const grids = useMemo(() => buildMonthGrids(entries, today), [entries, today]);
  const legend = useMemo(() => legendCounts(entries, statuses), [entries, statuses]);

  if (entries.length === 0) return null;

  const selectedDay = selectedDate === null ? null : findClassDay(grids, selectedDate);
  const detail = selectedDay ? dayDetailLines(selectedDay) : null;
  const showToday = gridsContain(grids, today);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm leading-6 font-semibold text-fg">Class by class</h3>
        <SegmentedControl<Mode>
          aria-label="Show classes as"
          size="sm"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'calendar', label: 'Calendar' },
            { value: 'list', label: 'List' },
          ]}
        />
      </div>

      <div className="mt-3">
        {mode === 'calendar' ? (
          <>
            <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">
              {grids.map((grid) => (
                <MonthCalendar key={grid.key} grid={grid} selectedDate={selectedDate} onSelect={(date) => setSelectedDate((current) => (current === date ? null : date))} />
              ))}
            </div>
            <div aria-live="polite" className="mt-4 min-h-10 rounded-lg bg-canvas-subtle px-3 py-2 text-[13px] leading-5 text-fg">
              {detail && selectedDay ? (
                <ul className="flex flex-col gap-0.5">
                  {detail.map((line, i) => (
                    <li key={i} className={i === 0 ? 'font-medium' : 'text-fg-muted'}>
                      {line}
                    </li>
                  ))}
                </ul>
              ) : (
                <span className="text-fg-muted">Select a class day to see the class and your status.</span>
              )}
            </div>
          </>
        ) : (
          <ClassList entries={entries} />
        )}
      </div>

      <ul aria-label="Legend" className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-fg-muted">
        {legend.statuses.map((s) => (
          <li key={s.key} className="inline-flex items-center gap-1.5">
            <Swatch color={s.color} />
            <span>
              {s.label} <span className="tnum font-semibold text-fg">{s.count}</span>
            </span>
          </li>
        ))}
        {legend.unmarked > 0 ? (
          <li className="inline-flex items-center gap-1.5">
            <Swatch className="border-2 border-danger" />
            <span>
              Not marked, counts as absent <span className="tnum font-semibold text-fg">{legend.unmarked}</span>
            </span>
          </li>
        ) : null}
        {legend.pending > 0 ? (
          <li className="inline-flex items-center gap-1.5">
            <Swatch className="bg-surface-2 ring-1 ring-inset ring-line" />
            <span>
              {PENDING_TEXT} <span className="tnum font-semibold text-fg">{legend.pending}</span>
            </span>
          </li>
        ) : null}
        {legend.upcoming > 0 ? (
          <li className="inline-flex items-center gap-1.5">
            <Swatch className="border border-dashed border-line-strong" />
            <span>
              Upcoming <span className="tnum font-semibold text-fg">{legend.upcoming}</span>
            </span>
          </li>
        ) : null}
        {mode === 'calendar' && showToday ? (
          <li className="inline-flex items-center gap-1.5">
            <Swatch className="ring-2 ring-primary" />
            <span>Today</span>
          </li>
        ) : null}
      </ul>
    </div>
  );
}
