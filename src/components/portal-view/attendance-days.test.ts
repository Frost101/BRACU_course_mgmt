import { describe, expect, it } from 'vitest';
import type { StudentView } from '@/server/queries/student-view';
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
} from './attendance-days';

type Attendance = NonNullable<StudentView['attendance']>;
type Session = Attendance['sessions'][number];

const STATUSES: Attendance['statuses'] = [
  { key: 'P', code: '1', label: 'Present', color: '#2E8B57', credit: 1, excludeFromTotal: false },
  { key: 'A', code: '0', label: 'Absent', color: '#1F2937', credit: 0, excludeFromTotal: false },
  { key: 'L', code: 'L', label: 'Late', color: '#D99A1E', credit: 0.5, excludeFromTotal: false },
];

const SESSIONS: Session[] = [
  { date: '2026-10-07', label: 'Lec-3', held: true, statusKey: 'P' },
  { date: '2026-09-30', label: 'Lec-2', held: true, statusKey: 'A' },
  { date: '2026-09-28', label: 'Lec-1', held: true, statusKey: null },
  { date: '2026-12-01', label: 'Lec-9', held: false, statusKey: null },
];

const entries = SESSIONS.map((s) => classEntryFor(s, STATUSES));

describe('classEntryFor', () => {
  it('marks a held class with its status', () => {
    expect(entries[0]).toMatchObject({ kind: 'marked', statusText: 'Present', color: '#2E8B57', code: '1' });
  });
  it('flags a held class without a record', () => {
    expect(entries[2]).toMatchObject({ kind: 'unmarked', statusText: NOT_MARKED_TEXT, color: null });
  });
  it('flags a class not held yet', () => {
    expect(entries[3]).toMatchObject({ kind: 'upcoming', statusText: UPCOMING_TEXT });
  });
  it('calls a past class with no attendance taken pending, and keeps today and later upcoming', () => {
    const past = { date: '2026-10-25', label: 'Lec-12', held: false, statusKey: null };
    expect(classEntryFor(past, STATUSES, '2026-11-05')).toMatchObject({ kind: 'pending', statusText: PENDING_TEXT, color: null });
    expect(classEntryFor({ ...past, date: '2026-11-05' }, STATUSES, '2026-11-05')).toMatchObject({ kind: 'upcoming' });
    expect(classEntryFor(past, STATUSES)).toMatchObject({ kind: 'upcoming' });
  });
  it('falls back to the key for an unknown status', () => {
    const entry = classEntryFor({ date: '2026-10-07', label: 'Lec-3', held: true, statusKey: 'Z' }, STATUSES);
    expect(entry).toMatchObject({ kind: 'marked', statusText: 'Z', color: null, code: null });
  });
});

describe('buildMonthGrids', () => {
  const grids = buildMonthGrids(entries, '2026-10-07');

  it('covers every month from the first class to the last, including empty ones', () => {
    expect(grids.map((g) => g.key)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
    expect(grids.map((g) => g.title)).toEqual(['September 2026', 'October 2026', 'November 2026', 'December 2026']);
  });

  it('starts weeks on Sunday and pads to full weeks', () => {
    const october = grids[1];
    expect(october).toBeDefined();
    // 1 Oct 2026 is a Thursday: four blank cells first.
    const firstWeek = october?.weeks[0] ?? [];
    expect(firstWeek).toHaveLength(7);
    expect(firstWeek.slice(0, 4)).toEqual([null, null, null, null]);
    expect(firstWeek[4]?.day).toBe(1);
    for (const grid of grids) for (const week of grid.weeks) expect(week).toHaveLength(7);
    const days = october?.weeks.flat().filter((c) => c !== null) ?? [];
    expect(days).toHaveLength(31);
  });

  it('attaches classes and marks today', () => {
    const day = findClassDay(grids, '2026-10-07');
    expect(day?.entries.map((e) => e.label)).toEqual(['Lec-3']);
    expect(day?.isToday).toBe(true);
    expect(findClassDay(grids, '2026-10-08')).toBeNull();
    expect(findClassDay(grids, '2026-09-28')?.isToday).toBe(false);
  });

  it('puts two classes on one day', () => {
    const two = buildMonthGrids(
      [
        classEntryFor({ date: '2026-10-07', label: 'Lec-3', held: true, statusKey: 'P' }, STATUSES),
        classEntryFor({ date: '2026-10-07', label: 'Lab-1', held: true, statusKey: 'L' }, STATUSES),
      ],
      null,
    );
    const day = findClassDay(two, '2026-10-07');
    expect(day?.entries.map((e) => e.label)).toEqual(['Lec-3', 'Lab-1']);
    expect(day && dayDetailLines(day)).toEqual(['Wed, 07 Oct 2026 · 2 classes', 'Lec-3 · Present', 'Lab-1 · Late']);
    expect(day && dayAccessibleName(day)).toBe('Wed, 07 Oct 2026, Lec-3, Present, Lab-1, Late');
  });

  it('handles a December to January range and an empty list', () => {
    const range = buildMonthGrids(
      [
        classEntryFor({ date: '2026-12-30', label: 'A', held: true, statusKey: 'P' }, STATUSES),
        classEntryFor({ date: '2027-01-02', label: 'B', held: true, statusKey: 'P' }, STATUSES),
      ],
      null,
    );
    expect(range.map((g) => g.key)).toEqual(['2026-12', '2027-01']);
    expect(buildMonthGrids([], null)).toEqual([]);
  });

  it('skips malformed dates', () => {
    const bad = classEntryFor({ date: 'soon', label: 'X', held: false, statusKey: null }, STATUSES);
    expect(buildMonthGrids([bad], null)).toEqual([]);
    expect(buildMonthLists([bad])).toEqual([]);
  });

  it('knows whether today is inside the covered months', () => {
    expect(gridsContain(grids, '2026-11-05')).toBe(true);
    expect(gridsContain(grids, '2027-01-05')).toBe(false);
    expect(gridsContain(grids, null)).toBe(false);
  });
});

describe('day text', () => {
  const grids = buildMonthGrids(entries, null);
  it('gives one line for one class', () => {
    const day = findClassDay(grids, '2026-10-07');
    expect(day && dayDetailLines(day)).toEqual(['Wed, 07 Oct 2026 · Lec-3 · Present']);
    expect(day && dayAccessibleName(day)).toBe('Wed, 07 Oct 2026, Lec-3, Present');
  });
  it('names an unmarked class', () => {
    const day = findClassDay(grids, '2026-09-28');
    expect(day && dayDetailLines(day)).toEqual([`Mon, 28 Sep 2026 · Lec-1 · ${NOT_MARKED_TEXT}`]);
  });
});

describe('buildMonthLists', () => {
  it('sorts by date and groups by month, skipping empty months', () => {
    const lists = buildMonthLists(entries);
    expect(lists.map((l) => l.key)).toEqual(['2026-09', '2026-10', '2026-12']);
    expect(lists[0]?.entries.map((e) => e.label)).toEqual(['Lec-1', 'Lec-2']);
  });
});

describe('legendCounts', () => {
  it('counts statuses that occur in configured order, plus not marked and upcoming', () => {
    expect(legendCounts(entries, STATUSES)).toEqual({
      statuses: [
        { key: 'P', label: 'Present', color: '#2E8B57', count: 1 },
        { key: 'A', label: 'Absent', color: '#1F2937', count: 1 },
      ],
      unmarked: 1,
      pending: 0,
      upcoming: 1,
    });
  });
});
