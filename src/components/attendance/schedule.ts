// Client-safe helpers for class labels and schedule generation. No I/O.
import { addDays, weekdayOf } from '@/lib/dates';

export const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const LEC_PATTERN = /^lec-(\d+)$/i;
// Two years is more than any semester needs and keeps a bad input from looping for long.
const MAX_SCAN_DAYS = 731;

export function lecLabel(n: number): string {
  return `Lec-${n}`;
}

/** True for labels of the form Lec-N (any case). Only these are numbered by date. */
export function isLecLabel(label: string): boolean {
  return LEC_PATTERN.test(label.trim());
}

export type LabelledSession = { id: string; date: string; position: number; label: string };

function bySessionOrder(a: LabelledSession, b: LabelledSession): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.position !== b.position) return a.position - b.position;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

/**
 * The label every Lec session should have: sessions whose label is Lec-N are numbered 1, 2, 3 in
 * date order (date, position, id). Other labels are left alone and are not in the result.
 */
export function lecLabels(sessions: readonly LabelledSession[]): Map<string, string> {
  const out = new Map<string, string>();
  let n = 0;
  for (const session of sessions.filter((s) => isLecLabel(s.label)).sort(bySessionOrder)) {
    n += 1;
    out.set(session.id, lecLabel(n));
  }
  return out;
}

const NEW_ID = '\uffff-new';

/** The label a new Lec class on `date` would get once it is saved (it sorts after the others on its date). */
export function suggestLecLabel(sessions: readonly LabelledSession[], date: string): string {
  const position = sessions.reduce((top, s) => Math.max(top, s.position), 0) + 1;
  const added: LabelledSession = { id: NEW_ID, date, position, label: lecLabel(0) };
  return lecLabels([...sessions, added]).get(NEW_ID) ?? lecLabel(1);
}

export type PlannedClass = { date: string; label: string };
export type SchedulePlan = { classes: PlannedClass[]; skipped: string[] };

/**
 * Walks forward from startDate and plans `count` classes on the chosen weekdays (0 = Sunday).
 * Dates that already have a class are skipped and listed in `skipped`. Labels are the ones the
 * classes will have after saving: Lec numbers follow the dates, so they can fall between old ones.
 */
export function planSchedule(input: {
  startDate: string;
  weekdays: readonly number[];
  count: number;
  existing: readonly LabelledSession[];
}): SchedulePlan {
  const days = new Set(input.weekdays);
  const taken = new Set(input.existing.map((s) => s.date));
  const classes: PlannedClass[] = [];
  const skipped: string[] = [];
  if (days.size === 0 || input.count <= 0) return { classes, skipped };

  for (let offset = 0; offset < MAX_SCAN_DAYS && classes.length < input.count; offset += 1) {
    const date = addDays(input.startDate, offset);
    if (!days.has(weekdayOf(date))) continue;
    if (taken.has(date)) {
      skipped.push(date);
      continue;
    }
    classes.push({ date, label: '' });
  }

  const firstPosition = input.existing.reduce((top, s) => Math.max(top, s.position), 0) + 1;
  const added = classes.map((item, index): LabelledSession => ({
    id: `${NEW_ID}-${String(index).padStart(4, '0')}`,
    date: item.date,
    position: firstPosition + index,
    label: lecLabel(0),
  }));
  const labels = lecLabels([...input.existing, ...added]);
  return {
    classes: classes.map((item, index) => ({ date: item.date, label: labels.get(added[index]?.id ?? '') ?? lecLabel(index + 1) })),
    skipped,
  };
}
