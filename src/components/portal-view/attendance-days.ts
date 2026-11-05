// Pure helpers for the day by day attendance view. Client-safe: no I/O, no clock.
import { formatDateLong, isISODate, weekdayOf } from '@/lib/dates';
import type { StudentView } from '@/server/queries/student-view';

type ViewAttendance = NonNullable<StudentView['attendance']>;
type ViewSession = ViewAttendance['sessions'][number];
type ViewStatus = ViewAttendance['statuses'][number];

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const NOT_MARKED_TEXT = 'Not marked, counts as absent';
export const UPCOMING_TEXT = 'Upcoming';
export const PENDING_TEXT = 'Not taken yet';

export type ClassEntry = {
  date: string;
  label: string;
  /** pending: the date has passed but no attendance was taken for the class yet, so it does not count. */
  kind: 'marked' | 'unmarked' | 'pending' | 'upcoming';
  /** Status the student was marked with. Null unless the class is marked. */
  statusKey: string | null;
  /** Status label, or the fixed text for unmarked and upcoming classes. */
  statusText: string;
  /** Teacher-chosen status color. Null unless the class is marked with a known status. */
  color: string | null;
  /** Code of the status, for the chip in the list. Null unless the class is marked with a known status. */
  code: string | null;
};

/**
 * What happened in one counted class. Held with a record: marked. Held without: unmarked. Not held:
 * pending when its date is before `today`, otherwise upcoming. Without `today` every class not held is upcoming.
 */
export function classEntryFor(session: ViewSession, statuses: ViewStatus[], today: string | null = null): ClassEntry {
  const base = { date: session.date, label: session.label };
  if (!session.held) {
    const pending = today !== null && session.date < today;
    return { ...base, kind: pending ? 'pending' : 'upcoming', statusKey: null, statusText: pending ? PENDING_TEXT : UPCOMING_TEXT, color: null, code: null };
  }
  if (session.statusKey === null) {
    return { ...base, kind: 'unmarked', statusKey: null, statusText: NOT_MARKED_TEXT, color: null, code: null };
  }
  const status = statuses.find((s) => s.key === session.statusKey);
  return {
    ...base,
    kind: 'marked',
    statusKey: session.statusKey,
    statusText: status?.label ?? session.statusKey,
    color: status?.color ?? null,
    code: status?.code ?? null,
  };
}

export type CalendarDay = {
  /** YYYY-MM-DD */
  date: string;
  day: number;
  /** Classes on this day in input order. Empty for a day without a class. */
  entries: ClassEntry[];
  isToday: boolean;
};

export type MonthGrid = {
  /** YYYY-MM */
  key: string;
  /** 'October 2026' */
  title: string;
  /** Weeks start on Sunday. Null pads the days outside the month. Every week has 7 cells. */
  weeks: Array<Array<CalendarDay | null>>;
};

export type MonthList = {
  key: string;
  title: string;
  entries: ClassEntry[];
};

function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

function monthTitle(key: string): string {
  const [year, month] = key.split('-');
  return `${MONTH_NAMES[Number(month) - 1] ?? ''} ${year ?? ''}`.trim();
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Entries with a real date, in date order. Same-day entries keep their input order. */
function sortedEntries(entries: ClassEntry[]): ClassEntry[] {
  return entries
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => isISODate(entry.date))
    .sort((a, b) => (a.entry.date === b.entry.date ? a.index - b.index : a.entry.date < b.entry.date ? -1 : 1))
    .map(({ entry }) => entry);
}

/** Next month key after 'YYYY-MM'. */
function nextMonthKey(key: string): string {
  const [year, month] = key.split('-').map(Number) as [number, number];
  return month === 12 ? `${String(year + 1).padStart(4, '0')}-01` : `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}`;
}

/**
 * One grid per month from the month of the first class to the month of the last, including months
 * in between that have no class. Sessions with a malformed date are left out.
 */
export function buildMonthGrids(entries: ClassEntry[], today: string | null): MonthGrid[] {
  const sorted = sortedEntries(entries);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!first || !last) return [];

  const byDate = new Map<string, ClassEntry[]>();
  for (const entry of sorted) byDate.set(entry.date, [...(byDate.get(entry.date) ?? []), entry]);

  const grids: MonthGrid[] = [];
  const lastKey = monthKey(last.date);
  for (let key = monthKey(first.date); key <= lastKey; key = nextMonthKey(key)) {
    const [year, month] = key.split('-').map(Number) as [number, number];
    const lead = weekdayOf(`${key}-01`);
    const cells: Array<CalendarDay | null> = Array.from({ length: lead }, () => null);
    for (let day = 1; day <= daysInMonth(year, month); day += 1) {
      const date = `${key}-${String(day).padStart(2, '0')}`;
      cells.push({ date, day, entries: byDate.get(date) ?? [], isToday: date === today });
    }
    while (cells.length % 7 !== 0) cells.push(null);
    const weeks: MonthGrid['weeks'] = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
    grids.push({ key, title: monthTitle(key), weeks });
  }
  return grids;
}

/** Chronological rows grouped by month. Months without a class are not listed. */
export function buildMonthLists(entries: ClassEntry[]): MonthList[] {
  const lists: MonthList[] = [];
  for (const entry of sortedEntries(entries)) {
    const key = monthKey(entry.date);
    const current = lists[lists.length - 1];
    if (current && current.key === key) current.entries.push(entry);
    else lists.push({ key, title: monthTitle(key), entries: [entry] });
  }
  return lists;
}

/** The class day for a date in a set of grids, or null when the date is not a class day. */
export function findClassDay(grids: MonthGrid[], date: string): CalendarDay | null {
  for (const grid of grids) {
    if (grid.key !== monthKey(date)) continue;
    for (const week of grid.weeks) {
      for (const cell of week) if (cell && cell.date === date && cell.entries.length > 0) return cell;
    }
  }
  return null;
}

/** 'Tue, 07 Oct 2026, Lec-3, Present' for screen readers. Several classes are joined with commas. */
export function dayAccessibleName(day: CalendarDay): string {
  const classes = day.entries.map((e) => `${e.label}, ${e.statusText}`).join(', ');
  return `${formatDateLong(day.date)}, ${classes}${day.isToday ? ', today' : ''}`;
}

/**
 * Detail lines for a selected day. One class gives 'Tue, 07 Oct 2026 · Lec-3 · Present'.
 * Several classes give a heading line followed by one 'Lec-3 · Present' line each.
 */
export function dayDetailLines(day: CalendarDay): string[] {
  const date = formatDateLong(day.date);
  const lines = day.entries.map((e) => `${e.label} · ${e.statusText}`);
  if (lines.length === 1) return [`${date} · ${lines[0] ?? ''}`];
  return [`${date} · ${lines.length} classes`, ...lines];
}

export type LegendCounts = {
  statuses: Array<{ key: string; label: string; color: string; count: number }>;
  unmarked: number;
  pending: number;
  upcoming: number;
};

/** Counts of classes per status that occurs, in the order the statuses are configured. */
export function legendCounts(entries: ClassEntry[], statuses: ViewStatus[]): LegendCounts {
  const counts = new Map<string, number>();
  let unmarked = 0;
  let pending = 0;
  let upcoming = 0;
  for (const entry of entries) {
    if (entry.kind === 'unmarked') unmarked += 1;
    else if (entry.kind === 'pending') pending += 1;
    else if (entry.kind === 'upcoming') upcoming += 1;
    else if (entry.statusKey !== null) counts.set(entry.statusKey, (counts.get(entry.statusKey) ?? 0) + 1);
  }
  return {
    statuses: statuses
      .filter((s) => (counts.get(s.key) ?? 0) > 0)
      .map((s) => ({ key: s.key, label: s.label, color: s.color, count: counts.get(s.key) ?? 0 })),
    unmarked,
    pending,
    upcoming,
  };
}

/** True when today falls inside the months the grids cover. */
export function gridsContain(grids: MonthGrid[], today: string | null): boolean {
  return today !== null && grids.some((g) => g.key === monthKey(today));
}
