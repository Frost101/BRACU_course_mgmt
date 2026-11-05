// Pure helpers for the student portal view. Client-safe: no I/O.
import { formatDateShort, isISODate, weekdayOf } from '@/lib/dates';
import { fmt } from '@/lib/format';
import type { RequiredForGrade } from '@/lib/grading';
import type { BandTone } from '@/lib/attendance';
import type { StudentPredictor, StudentView } from '@/server/queries/student-view';

type ViewAttendance = NonNullable<StudentView['attendance']>;
type ViewSession = ViewAttendance['sessions'][number];
type ViewStatus = ViewAttendance['statuses'][number];
type ViewComponent = StudentView['components'][number];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function pluralize(count: number, one: string, many: string = `${one}s`): string {
  return count === 1 ? one : many;
}

/** 'Sun 13 Sep'. Falls back to the raw text for a malformed date. */
export function dayLabel(iso: string): string {
  if (!isISODate(iso)) return iso;
  return `${WEEKDAYS[weekdayOf(iso)] ?? ''} ${formatDateShort(iso)}`;
}

export type Bubble = {
  kind: 'marked' | 'unmarked' | 'upcoming';
  /** Teacher-chosen color of the status, only for marked sessions with a known status. */
  color: string | null;
  /** Used as the tooltip and the accessible name. */
  title: string;
};

/** One dot per counted session. Held with a record: filled. Held without: outlined as absent. Not held yet: hollow. */
export function bubbleFor(session: ViewSession, statuses: ViewStatus[]): Bubble {
  const prefix = `${session.label}, ${dayLabel(session.date)}`;
  if (!session.held) return { kind: 'upcoming', color: null, title: `${prefix}: Upcoming` };
  if (session.statusKey === null) {
    return { kind: 'unmarked', color: null, title: `${prefix}: Not marked (counts as absent)` };
  }
  const status = statuses.find((s) => s.key === session.statusKey);
  return {
    kind: 'marked',
    color: status?.color ?? null,
    title: `${prefix}: ${status?.label ?? session.statusKey}`,
  };
}

/** The line under the attendance ring. Null when the course has no planned total. */
export function canStillMissText(canStillMiss: number | null, threshold: number): string | null {
  if (canStillMiss === null) return null;
  const limit = fmt(threshold);
  if (canStillMiss < 0) return `You can no longer reach ${limit}% this semester.`;
  if (canStillMiss === 0) return `Attend every remaining class to stay at ${limit}%.`;
  return `You can miss ${canStillMiss} more ${pluralize(canStillMiss, 'class', 'classes')} and stay at ${limit}%.`;
}

export function belowThresholdText(threshold: number): string {
  const limit = fmt(threshold);
  return `You are below ${limit}%. You need at least ${limit}% to sit the final exam.`;
}

export function bandTone(tone: BandTone): 'accent' | 'primary' | 'warning' | 'danger' {
  if (tone === 'good') return 'accent';
  if (tone === 'ok') return 'primary';
  if (tone === 'warn') return 'warning';
  return 'danger';
}

/** 'Best 3 of 4 count', 'Average of all items', or null for a plain total. */
export function ruleText(component: ViewComponent): string | null {
  if (component.aggregation === 'best_n' && component.bestN !== null) {
    const regular = component.items.filter((i) => i.kind === 'regular').length;
    return regular > component.bestN
      ? `Best ${component.bestN} of ${regular} count`
      : `Best ${component.bestN} count`;
  }
  if (component.aggregation === 'average') return 'Average of all items';
  return null;
}

/**
 * Components that get a slider: those with unpublished regular work, and those with no regular items
 * at all (the predictor treats the whole component as remaining work).
 */
export function predictorComponentIds(predictor: StudentPredictor): string[] {
  return predictor.components
    .filter((component) => {
      const own = predictor.items.filter((i) => i.componentId === component.id);
      const regular = own.filter((i) => i.kind === 'regular');
      return regular.length === 0 || regular.some((i) => !i.published);
    })
    .map((c) => c.id);
}

export type NeedRow = {
  letter: string;
  min: number;
  status: 'reachable' | 'unreachable';
  neededPercent: number | null;
};

export type WhatYouNeed = {
  /** Best letter already guaranteed whatever happens on the remaining work. */
  secured: string | null;
  /** Letters above the predicted result: reachable ones from nearest to furthest, then the next one out of reach. */
  rows: NeedRow[];
};

export function whatYouNeed(required: RequiredForGrade[], predictedRounded: number): WhatYouNeed {
  const sorted = [...required].sort((a, b) => b.min - a.min);
  const secured = sorted.find((r) => r.status === 'secured')?.letter ?? null;
  const above = sorted.filter((r) => r.status !== 'secured' && r.min > predictedRounded).sort((a, b) => a.min - b.min);
  const rows: NeedRow[] = [];
  for (const row of above) {
    if (row.status === 'unreachable') {
      rows.push({ letter: row.letter, min: row.min, status: 'unreachable', neededPercent: null });
      break;
    }
    rows.push({ letter: row.letter, min: row.min, status: 'reachable', neededPercent: row.neededPercent });
  }
  return { secured, rows };
}

/** Part of the marks still to come for a component, in marks. */
export function remainingMarks(component: Pick<ViewComponent, 'weight' | 'possibleSoFar'>): number {
  return Math.max(0, component.weight - component.possibleSoFar);
}

/** The /me hero line. Names the teacher only when every current course has the same one. */
export function homeSubtitle(courseCount: number, facultyNames: string[]): string {
  if (courseCount === 0) return 'Your marks and attendance will show here.';
  const base = `You are in ${courseCount} ${pluralize(courseCount, 'course')} right now`;
  const names = new Set(facultyNames.map((n) => n.trim()));
  const [only] = [...names];
  return names.size === 1 && only !== undefined && only !== '' ? `${base}, taught by ${only}.` : `${base}.`;
}

export function firstName(name: string): string {
  const first = name.trim().split(/\s+/)[0];
  return first === undefined || first === '' ? 'there' : first;
}
