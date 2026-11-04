import { clean, roundHalfUp } from '../grading/round';
import { statusByKey } from './statuses';
import type {
  AEnrollment,
  ARecord,
  ASession,
  AttendanceBand,
  AttendanceConfig,
  AttendanceResult,
  StudentAttendance,
} from './types';

export type AttendanceInput = {
  sessions: ASession[];
  records: ARecord[];
  enrollments: AEnrollment[];
  config: AttendanceConfig;
};

type Held = { ids: string[]; plannedTotal: number | null };

/** Rounds a raw percentage to the configured step: 13.04 with step 0.5 and ceil gives 13.5. */
export function roundPercent(raw: number, config: Pick<AttendanceConfig, 'roundingStep' | 'roundingMode'>): number {
  const step = config.roundingStep;
  if (step <= 0) return clean(raw);
  const units = roundHalfUp(raw / step, 6);
  const whole =
    config.roundingMode === 'ceil'
      ? Math.ceil(units)
      : config.roundingMode === 'floor'
        ? Math.floor(units)
        : roundHalfUp(units, 0);
  return clean(step * whole);
}

export function bandFor(percent: number, bands: AttendanceBand[]): AttendanceBand | null {
  let best: AttendanceBand | null = null;
  for (const band of bands) {
    if (percent >= band.min && (best === null || band.min > best.min)) best = band;
  }
  return best;
}

function percentOf(credit: number, denominator: number, config: AttendanceConfig) {
  if (denominator <= 0) return { rawPercent: null, percent: null };
  const rawPercent = clean((credit * 100) / denominator);
  return { rawPercent, percent: roundPercent(rawPercent, config) };
}

function findHeld(input: AttendanceInput, recordedSessions: Set<string>): Held {
  const counted = input.sessions.filter((s) => s.counts);
  const held = counted
    .filter((s) => recordedSessions.has(s.id))
    .sort((a, b) => (a.date === b.date ? a.position - b.position : a.date < b.date ? -1 : 1));
  const planned = input.config.plannedClasses ?? (counted.length > held.length ? counted.length : null);
  return { ids: held.map((s) => s.id), plannedTotal: planned };
}

/**
 * How many of the remaining planned classes the student can skip and still reach the threshold.
 * Null without a planned total, -1 when even attending every remaining class is not enough.
 */
function canStillMiss(
  config: AttendanceConfig,
  credit: number,
  excluded: number,
  heldCount: number,
  plannedTotal: number | null,
): number | null {
  if (plannedTotal === null) return null;
  const remaining = Math.max(plannedTotal - heldCount, 0);
  // Once every remaining class is held both denominator modes end at the planned total.
  const finalDenominator = Math.max(plannedTotal, heldCount) - excluded;
  const presentCredit = statusByKey(config, config.presentKey)?.credit ?? 1;
  for (let miss = remaining; miss >= 0; miss -= 1) {
    const finalCredit = credit + (remaining - miss) * presentCredit;
    const { percent } = percentOf(finalCredit, finalDenominator, config);
    if (percent === null || percent >= config.threshold) return miss;
  }
  return -1;
}

function computeStudent(
  enrollmentId: string,
  recordOf: (sessionId: string) => string | undefined,
  held: Held,
  config: AttendanceConfig,
): StudentAttendance {
  const countsByStatus: Record<string, number> = Object.fromEntries(config.statuses.map((s) => [s.key, 0]));
  let credit = 0;
  let excluded = 0;
  let unmarked = 0;

  for (const sessionId of held.ids) {
    const key = recordOf(sessionId);
    if (key === undefined) {
      unmarked += 1;
      continue;
    }
    countsByStatus[key] = (countsByStatus[key] ?? 0) + 1;
    const status = statusByKey(config, key);
    if (status?.excludeFromTotal) excluded += 1;
    else credit += status?.credit ?? 0;
  }

  const heldCount = held.ids.length;
  const base = config.denominator === 'planned' ? Math.max(held.plannedTotal ?? heldCount, heldCount) : heldCount;
  const denominator = base - excluded;
  const { rawPercent, percent } = percentOf(credit, denominator, config);
  const band = percent === null ? null : bandFor(percent, config.bands);

  return {
    enrollmentId,
    credit: clean(credit),
    denominator,
    rawPercent,
    percent,
    band: band ? { label: band.label, tone: band.tone } : null,
    belowThreshold: percent !== null && percent < config.threshold,
    countsByStatus,
    unmarked,
    heldCount,
    excludedCount: excluded,
    plannedTotal: held.plannedTotal,
    canStillMiss: canStillMiss(config, credit, excluded, heldCount, held.plannedTotal),
  };
}

function sessionStatsOf(
  sessions: ASession[],
  records: ARecord[],
  activeIds: Set<string>,
  config: AttendanceConfig,
): AttendanceResult['sessionStats'] {
  const stats: AttendanceResult['sessionStats'] = {};
  for (const session of sessions) stats[session.id] = { present: 0, marked: 0 };
  for (const record of records) {
    const stat = stats[record.sessionId];
    if (!stat || !activeIds.has(record.enrollmentId)) continue;
    stat.marked += 1;
    if ((statusByKey(config, record.statusKey)?.credit ?? 0) > 0) stat.present += 1;
  }
  return stats;
}

export function computeAttendance(input: AttendanceInput): AttendanceResult {
  const { sessions, records, enrollments, config } = input;
  const knownSessions = new Set(sessions.map((s) => s.id));

  // enrollmentId -> sessionId -> statusKey; records of unknown sessions are dropped.
  const recordMap = new Map<string, Map<string, string>>();
  const recordedSessions = new Set<string>();
  for (const record of records) {
    if (!knownSessions.has(record.sessionId)) continue;
    recordedSessions.add(record.sessionId);
    const forStudent = recordMap.get(record.enrollmentId) ?? new Map<string, string>();
    forStudent.set(record.sessionId, record.statusKey);
    recordMap.set(record.enrollmentId, forStudent);
  }

  const held = findHeld(input, recordedSessions);
  const students: Record<string, StudentAttendance> = {};
  for (const enrollment of enrollments) {
    const forStudent = recordMap.get(enrollment.id);
    students[enrollment.id] = computeStudent(enrollment.id, (sid) => forStudent?.get(sid), held, config);
  }

  const active = enrollments.filter((e) => e.status === 'active');
  const percents = active.flatMap((e) => {
    const percent = students[e.id]?.percent;
    return percent === null || percent === undefined ? [] : [percent];
  });
  const averagePercent =
    percents.length === 0 ? null : clean(percents.reduce((acc, p) => acc + p, 0) / percents.length);

  return {
    students,
    heldSessionIds: held.ids,
    sessionStats: sessionStatsOf(sessions, records, new Set(active.map((e) => e.id)), config),
    averagePercent,
  };
}
