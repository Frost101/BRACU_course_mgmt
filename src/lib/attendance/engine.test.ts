import { describe, expect, it } from 'vitest';
import { DEFAULT_COURSE_SETTINGS } from '../settings/course-settings';
import { bandFor, computeAttendance, roundPercent } from './engine';
import type { AEnrollment, ARecord, ASession, AttendanceConfig, AttendanceStatus } from './types';

const DEFAULT = DEFAULT_COURSE_SETTINGS.attendance;

function status(key: string, credit: number, extra: Partial<AttendanceStatus> = {}): AttendanceStatus {
  return { key, code: key, label: key, credit, excludeFromTotal: false, exportValue: credit > 0 ? 1 : 0, color: '#000000', ...extra };
}

/** P and A as in the defaults; S and L carry no credit, as in the sheet parity fixture. */
const NO_CREDIT_SL: AttendanceStatus[] = [
  status('P', 1),
  status('A', 0),
  status('L', 0),
  status('S', 0),
  status('X', 0, { excludeFromTotal: true }),
];

function config(overrides: Partial<AttendanceConfig> = {}): AttendanceConfig {
  return { ...DEFAULT, statuses: NO_CREDIT_SL, ...overrides };
}

function sessions(count: number, overrides: Partial<ASession> = {}): ASession[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `s${i + 1}`,
    date: `2026-10-${String(i + 1).padStart(2, '0')}`,
    label: `Lec-${i + 1}`,
    counts: true,
    position: i,
    ...overrides,
  }));
}

function enrolled(...ids: string[]): AEnrollment[] {
  return ids.map((id) => ({ id, status: 'active' as const }));
}

/** Records for sessions s1..sN of one student: the first `present` get P, the rest get `rest`. */
function pattern(enrollmentId: string, total: number, present: number, rest = 'A'): ARecord[] {
  return Array.from({ length: total }, (_, i) => ({
    sessionId: `s${i + 1}`,
    enrollmentId,
    statusKey: i < present ? 'P' : rest,
  }));
}

describe('sheet parity', () => {
  it('planned 23 with S and L worth nothing: 3 to 8 attended', () => {
    const expected: Array<[number, number]> = [
      [3, 13.5],
      [4, 17.5],
      [5, 22],
      [6, 26.5],
      [7, 30.5],
      [8, 35],
    ];
    for (const [attended, percent] of expected) {
      const rest = attended % 2 === 0 ? 'S' : 'L';
      const r = computeAttendance({
        sessions: sessions(21),
        records: pattern('e1', 21, attended, rest),
        enrollments: enrolled('e1'),
        config: config({ denominator: 'planned', plannedClasses: 23 }),
      });
      const s = r.students.e1;
      expect([attended, s?.denominator, s?.percent]).toEqual([attended, 23, percent]);
      expect(s?.band?.label).toBe('Barred');
      expect(s?.belowThreshold).toBe(true);
    }
  });

  it('11 of 20 gives 55 and 14 of 25 gives 56 with ceil 0.5', () => {
    const a = computeAttendance({ sessions: sessions(20), records: pattern('e1', 20, 11), enrollments: enrolled('e1'), config: config() });
    expect(a.students.e1?.percent).toBe(55);
    const b = computeAttendance({ sessions: sessions(25), records: pattern('e1', 25, 14), enrollments: enrolled('e1'), config: config() });
    expect(b.students.e1?.percent).toBe(56);
  });

  it('23 of 40 gives 57.5 with floor 0.5', () => {
    const r = computeAttendance({
      sessions: sessions(40),
      records: pattern('e1', 40, 23),
      enrollments: enrolled('e1'),
      config: config({ roundingMode: 'floor' }),
    });
    expect(r.students.e1?.percent).toBe(57.5);
    expect(r.students.e1?.rawPercent).toBe(57.5);
  });
});

describe('roundPercent', () => {
  const cfg = (roundingStep: number, roundingMode: 'ceil' | 'round' | 'floor') => ({ roundingStep, roundingMode });

  it('applies the mode at step 1', () => {
    expect(roundPercent(100 / 3, cfg(1, 'floor'))).toBe(33);
    expect(roundPercent(100 / 3, cfg(1, 'round'))).toBe(33);
    expect(roundPercent(100 / 3, cfg(1, 'ceil'))).toBe(34);
    expect(roundPercent(200 / 3, cfg(1, 'round'))).toBe(67);
  });

  it('applies the mode at step 0.5', () => {
    expect(roundPercent(100 / 3, cfg(0.5, 'floor'))).toBe(33);
    expect(roundPercent(100 / 3, cfg(0.5, 'round'))).toBe(33.5);
    expect(roundPercent(100 / 3, cfg(0.5, 'ceil'))).toBe(33.5);
  });

  it('only cleans the value at step 0', () => {
    expect(roundPercent(100 / 3, cfg(0, 'ceil'))).toBe(33.333333);
  });

  it('is not fooled by float noise just above a step', () => {
    expect(roundPercent(70.00000000000001, cfg(0.5, 'ceil'))).toBe(70);
  });
});

describe('bands and threshold', () => {
  it('picks the first band at or below the percent', () => {
    const labels = [100, 90, 89.5, 80, 70, 69.5, 0].map((p) => bandFor(p, DEFAULT.bands)?.label);
    expect(labels).toEqual(['Very Good', 'Very Good', 'Good', 'Good', 'Marginal', 'Barred', 'Barred']);
    expect(bandFor(-1, DEFAULT.bands)).toBeNull();
  });

  it('flags only percents below the threshold', () => {
    const run = (present: number) =>
      computeAttendance({ sessions: sessions(10), records: pattern('e1', 10, present), enrollments: enrolled('e1'), config: config() }).students.e1;
    expect(run(7)?.belowThreshold).toBe(false);
    expect(run(7)?.band?.tone).toBe('warn');
    expect(run(6)?.belowThreshold).toBe(true);
    expect(run(6)?.band?.tone).toBe('bad');
  });

  it('has no percent, band or warning before any class is held', () => {
    const r = computeAttendance({ sessions: sessions(3), records: [], enrollments: enrolled('e1'), config: config() });
    expect(r.students.e1).toMatchObject({ percent: null, rawPercent: null, band: null, belowThreshold: false, denominator: 0 });
    expect(r.heldSessionIds).toEqual([]);
    expect(r.averagePercent).toBeNull();
  });
});

describe('held sessions', () => {
  it('holds a session once it has a record, in date order', () => {
    const list = [
      { id: 'late', date: '2026-10-09', label: 'B', counts: true, position: 0 },
      { id: 'early', date: '2026-10-02', label: 'A', counts: true, position: 1 },
      { id: 'future', date: '2026-10-20', label: 'C', counts: true, position: 2 },
    ];
    const records: ARecord[] = [
      { sessionId: 'late', enrollmentId: 'e1', statusKey: 'P' },
      { sessionId: 'early', enrollmentId: 'e1', statusKey: 'P' },
    ];
    const r = computeAttendance({ sessions: list, records, enrollments: enrolled('e1'), config: config() });
    expect(r.heldSessionIds).toEqual(['early', 'late']);
    expect(r.students.e1?.heldCount).toBe(2);
  });

  it('ignores sessions with counts = false', () => {
    const list = [...sessions(2), { id: 'extra', date: '2026-11-01', label: 'Makeup', counts: false, position: 9 }];
    const records: ARecord[] = [...pattern('e1', 2, 1), { sessionId: 'extra', enrollmentId: 'e1', statusKey: 'P' }];
    const r = computeAttendance({ sessions: list, records, enrollments: enrolled('e1'), config: config() });
    expect(r.heldSessionIds).toEqual(['s1', 's2']);
    expect(r.students.e1).toMatchObject({ credit: 1, denominator: 2, percent: 50 });
  });

  it('ignores records of sessions that do not exist', () => {
    const records: ARecord[] = [{ sessionId: 'gone', enrollmentId: 'e1', statusKey: 'P' }];
    const r = computeAttendance({ sessions: sessions(1), records, enrollments: enrolled('e1'), config: config() });
    expect(r.heldSessionIds).toEqual([]);
  });

  it('treats a missing record in a held session as absent and counts it as unmarked', () => {
    const records = [...pattern('e1', 4, 4), ...pattern('e2', 4, 2).slice(0, 3)];
    const r = computeAttendance({ sessions: sessions(4), records, enrollments: enrolled('e1', 'e2'), config: config() });
    expect(r.students.e1).toMatchObject({ unmarked: 0, percent: 100 });
    // e2: P, P, A recorded and one session without a record: 2 of 4
    expect(r.students.e2).toMatchObject({ unmarked: 1, credit: 2, denominator: 4, percent: 50 });
    expect(r.students.e2?.countsByStatus).toEqual({ P: 2, A: 1, L: 0, S: 0, X: 0 });
  });
});

describe('excluded statuses', () => {
  it('removes the session from that student denominator', () => {
    const records: ARecord[] = [
      ...pattern('e1', 10, 8, 'X'),
      ...pattern('e2', 10, 8, 'A'),
    ];
    const r = computeAttendance({ sessions: sessions(10), records, enrollments: enrolled('e1', 'e2'), config: config() });
    expect(r.students.e1).toMatchObject({ credit: 8, denominator: 8, percent: 100, excludedCount: 2 });
    expect(r.students.e2).toMatchObject({ credit: 8, denominator: 10, percent: 80, excludedCount: 0 });
  });

  it('subtracts from the planned denominator too', () => {
    const r = computeAttendance({
      sessions: sessions(4),
      records: pattern('e1', 4, 3, 'X'),
      enrollments: enrolled('e1'),
      config: config({ denominator: 'planned', plannedClasses: 10 }),
    });
    expect(r.students.e1).toMatchObject({ denominator: 9, percent: 33.5 }); // 3 / 9 = 33.33, ceil 0.5
  });
});

describe('denominators and planned total', () => {
  it('uses at least the held count when planned is smaller than held', () => {
    const r = computeAttendance({
      sessions: sessions(8),
      records: pattern('e1', 8, 4),
      enrollments: enrolled('e1'),
      config: config({ denominator: 'planned', plannedClasses: 5 }),
    });
    expect(r.students.e1).toMatchObject({ denominator: 8, percent: 50, plannedTotal: 5 });
  });

  it('uses the number of counted sessions as planned total when more exist than are held', () => {
    const r = computeAttendance({ sessions: sessions(10), records: pattern('e1', 6, 6), enrollments: enrolled('e1'), config: config() });
    expect(r.students.e1?.plannedTotal).toBe(10);
    // held denominator stays at held classes
    expect(r.students.e1?.denominator).toBe(6);
    const planned = computeAttendance({ sessions: sessions(10), records: pattern('e1', 6, 6), enrollments: enrolled('e1'), config: config({ denominator: 'planned' }) });
    expect(planned.students.e1).toMatchObject({ denominator: 10, percent: 60 });
  });

  it('has no planned total when every counted session is held and nothing is planned', () => {
    const r = computeAttendance({ sessions: sessions(6), records: pattern('e1', 6, 6), enrollments: enrolled('e1'), config: config() });
    expect(r.students.e1?.plannedTotal).toBeNull();
    expect(r.students.e1?.canStillMiss).toBeNull();
  });

  it('prefers plannedClasses over the session count', () => {
    const r = computeAttendance({ sessions: sessions(10), records: pattern('e1', 6, 6), enrollments: enrolled('e1'), config: config({ plannedClasses: 30 }) });
    expect(r.students.e1?.plannedTotal).toBe(30);
  });
});

describe('canStillMiss', () => {
  const run = (present: number, held = 10) =>
    computeAttendance({
      sessions: sessions(held),
      records: pattern('e1', held, present),
      enrollments: enrolled('e1'),
      config: config({ plannedClasses: 20 }),
    }).students.e1?.canStillMiss;

  it('counts how many of the remaining classes can be skipped', () => {
    // 20 planned, 70% needed: 14 credits. 9 now, 10 left: 9 + (10 - k) >= 14 gives k = 5.
    expect(run(9)).toBe(5);
  });

  it('is 0 when every remaining class must be attended', () => {
    expect(run(4)).toBe(0);
  });

  it('is -1 when even full attendance is not enough', () => {
    expect(run(3)).toBe(-1);
  });

  it('checks the current percent when nothing is left to attend', () => {
    const at = (present: number) =>
      computeAttendance({ sessions: sessions(10), records: pattern('e1', 10, present), enrollments: enrolled('e1'), config: config({ plannedClasses: 10 }) }).students.e1?.canStillMiss;
    expect(at(7)).toBe(0);
    expect(at(6)).toBe(-1);
  });

  it('uses the credit of the present status', () => {
    const half = config({ plannedClasses: 20, statuses: [status('P', 0.5), status('A', 0)] });
    const r = computeAttendance({ sessions: sessions(10), records: pattern('e1', 10, 10), enrollments: enrolled('e1'), config: half });
    // credit 5 now; each remaining class adds 0.5; need 14: 5 + 0.5 * 10 = 10 < 14
    expect(r.students.e1?.canStillMiss).toBe(-1);
  });
});

describe('class summaries', () => {
  it('averages only active students', () => {
    const list: AEnrollment[] = [
      { id: 'e1', status: 'active' },
      { id: 'e2', status: 'active' },
      { id: 'e3', status: 'withdrawn' },
    ];
    const records = [...pattern('e1', 4, 4), ...pattern('e2', 4, 2), ...pattern('e3', 4, 0)];
    const r = computeAttendance({ sessions: sessions(4), records, enrollments: list, config: config() });
    expect(r.averagePercent).toBe(75);
    expect(r.students.e3?.percent).toBe(0);
  });

  it('counts present (credit above 0) and marked records per session, active students only', () => {
    const list: AEnrollment[] = [
      { id: 'e1', status: 'active' },
      { id: 'e2', status: 'active' },
      { id: 'e3', status: 'withdrawn' },
    ];
    const records: ARecord[] = [
      { sessionId: 's1', enrollmentId: 'e1', statusKey: 'P' },
      { sessionId: 's1', enrollmentId: 'e2', statusKey: 'S' },
      { sessionId: 's1', enrollmentId: 'e3', statusKey: 'P' },
      { sessionId: 's2', enrollmentId: 'e1', statusKey: 'A' },
    ];
    const withCredit = config({ statuses: [status('P', 1), status('A', 0), status('S', 0.5), status('L', 0)] });
    const r = computeAttendance({ sessions: sessions(3), records, enrollments: list, config: withCredit });
    expect(r.sessionStats).toEqual({
      s1: { present: 2, marked: 2 },
      s2: { present: 0, marked: 1 },
      s3: { present: 0, marked: 0 },
    });
  });

  it('keeps unknown status keys out of the credit but in the counts', () => {
    const records: ARecord[] = [{ sessionId: 's1', enrollmentId: 'e1', statusKey: 'gone' }];
    const r = computeAttendance({ sessions: sessions(1), records, enrollments: enrolled('e1'), config: config() });
    expect(r.students.e1).toMatchObject({ credit: 0, denominator: 1 });
    expect(r.students.e1?.countsByStatus.gone).toBe(1);
  });
});
