// Client-safe helpers for class labels and schedule generation. No I/O.
import { addDays, weekdayOf } from '@/lib/dates';

export const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const LEC_PATTERN = /^lec-(\d+)$/i;
// Two years is more than any semester needs and keeps a bad input from looping for long.
const MAX_SCAN_DAYS = 731;

/** The next number after the existing sessions: never below the session count, never a repeated Lec-N. */
export function nextLecNumber(labels: readonly string[]): number {
  let highest = 0;
  for (const label of labels) {
    const match = LEC_PATTERN.exec(label.trim());
    if (match?.[1]) highest = Math.max(highest, Number(match[1]));
  }
  return Math.max(labels.length, highest) + 1;
}

export function lecLabel(n: number): string {
  return `Lec-${n}`;
}

export type PlannedClass = { date: string; label: string };
export type SchedulePlan = { classes: PlannedClass[]; skipped: string[] };

/**
 * Walks forward from startDate and plans `count` classes on the chosen weekdays (0 = Sunday).
 * Dates that already have a class are skipped and listed in `skipped`. Labels continue from `firstNumber`.
 */
export function planSchedule(input: {
  startDate: string;
  weekdays: readonly number[];
  count: number;
  existingDates: readonly string[];
  firstNumber: number;
}): SchedulePlan {
  const days = new Set(input.weekdays);
  const taken = new Set(input.existingDates);
  const classes: PlannedClass[] = [];
  const skipped: string[] = [];
  if (days.size === 0 || input.count <= 0) return { classes, skipped };

  let number = input.firstNumber;
  for (let offset = 0; offset < MAX_SCAN_DAYS && classes.length < input.count; offset += 1) {
    const date = addDays(input.startDate, offset);
    if (!days.has(weekdayOf(date))) continue;
    if (taken.has(date)) {
      skipped.push(date);
      continue;
    }
    classes.push({ date, label: lecLabel(number) });
    number += 1;
  }
  return { classes, skipped };
}
