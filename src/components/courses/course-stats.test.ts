import { describe, expect, it } from 'vitest';
import { DEFAULT_COURSE_SETTINGS } from '@/lib/settings/course-settings';
import { backupAge, buildChecklist, computeCourseStats, currentSemesterParts, isSetupComplete } from './course-stats';

type Input = Parameters<typeof computeCourseStats>[0];

function student(id: string, status: 'active' | 'withdrawn', hasPassword: boolean): Input['students'][number] {
  return {
    enrollmentId: id,
    studentId: `s-${id}`,
    studentCode: id,
    name: id,
    email: null,
    serial: null,
    status,
    specialGrade: null,
    note: null,
    hasPassword,
    lastLoginAt: null,
  };
}

function bundle(overrides: Partial<Input> = {}): Input {
  return {
    students: [student('a', 'active', true), student('b', 'active', false), student('c', 'withdrawn', true)],
    components: [
      { id: 'q', name: 'Quiz', weight: 40, aggregation: 'sum', bestN: null, capAtWeight: true, decimals: null, position: 0 },
      { id: 'f', name: 'Final', weight: 60, aggregation: 'sum', bestN: null, capAtWeight: true, decimals: null, position: 1 },
    ],
    items: [
      { id: 'i1', componentId: 'q', name: 'Q1', maxMarks: 10, kind: 'regular', published: true, position: 0, coTag: null, date: null },
      { id: 'i2', componentId: 'f', name: 'Final', maxMarks: 50, kind: 'regular', published: false, position: 0, coTag: null, date: null },
    ],
    sessions: [
      { id: 'x1', date: '2026-09-01', label: 'Lec-1', counts: true, position: 0, topic: null },
      { id: 'x2', date: '2026-09-03', label: 'Lec-2', counts: true, position: 1, topic: null },
      { id: 'x3', date: '2026-09-08', label: 'Lec-3', counts: false, position: 2, topic: null },
    ],
    settings: structuredClone(DEFAULT_COURSE_SETTINGS),
    ...overrides,
  };
}

const attendance = {
  students: { a: { belowThreshold: true }, b: { belowThreshold: false }, c: { belowThreshold: true } },
  heldSessionIds: ['x1'],
  averagePercent: 80,
} as unknown as Parameters<typeof computeCourseStats>[1];

const grades = { totalStats: { avg: 71.5, min: 1, max: 2, median: 3, count: 2 } };

describe('computeCourseStats', () => {
  it('counts active students, items and below-threshold students among active only', () => {
    const stats = computeCourseStats(bundle(), attendance, grades);
    expect(stats.activeStudents).toBe(2);
    expect(stats.withdrawnStudents).toBe(1);
    expect(stats.belowThreshold).toBe(1);
    expect(stats.publishedItems).toBe(1);
    expect(stats.totalItems).toBe(2);
    expect(stats.invitedStudents).toBe(1);
    expect(stats.weightTotal).toBe(100);
    expect(stats.classAverage).toBe(71.5);
  });

  it('plans from the schedule unless the settings say otherwise', () => {
    expect(computeCourseStats(bundle(), attendance, grades).plannedClasses).toBe(2);
    const settings = structuredClone(DEFAULT_COURSE_SETTINGS);
    settings.attendance.plannedClasses = 26;
    expect(computeCourseStats(bundle({ settings }), attendance, grades).plannedClasses).toBe(26);
  });

  it('has no class average without totals', () => {
    const empty = { totalStats: { avg: null, min: null, max: null, median: null, count: 0 } };
    expect(computeCourseStats(bundle(), attendance, empty).classAverage).toBeNull();
  });
});

describe('buildChecklist', () => {
  it('marks everything open for an empty course', () => {
    const stats = computeCourseStats(bundle({ students: [], components: [], items: [], sessions: [] }), attendance, grades);
    const steps = buildChecklist(stats, 'c1');
    expect(steps.map((s) => s.done)).toEqual([false, false, false]);
    expect(steps[0]?.href).toBe('/courses/c1/students/import');
    expect(steps[1]?.href).toBe('/courses/c1/assessments');
    expect(steps[2]?.href).toBe('/courses/c1/portal');
    expect(isSetupComplete(steps)).toBe(false);
  });

  it('detects weights that do not add up', () => {
    const base = bundle();
    const first = base.components[0];
    if (!first) throw new Error('fixture');
    const stats = computeCourseStats(bundle({ components: [{ ...first, weight: 30 }] }), attendance, grades);
    const steps = buildChecklist(stats, 'c1');
    expect(steps[1]?.done).toBe(false);
    expect(steps[1]?.detail).toBe('Weights add up to 30 of 100.');
  });

  it('is complete when roster, weights and invites are done', () => {
    const stats = computeCourseStats(bundle({ students: [student('a', 'active', true)] }), attendance, grades);
    expect(isSetupComplete(buildChecklist(stats, 'c1'))).toBe(true);
  });
});

describe('backupAge', () => {
  const now = Date.UTC(2026, 10, 3, 12);
  it('describes the age in days', () => {
    expect(backupAge(null, now)).toBe('No backup yet');
    expect(backupAge(now - 3_600_000, now)).toBe('Last backup: today');
    expect(backupAge(now - 86_400_000, now)).toBe('Last backup: 1 day ago');
    expect(backupAge(now - 5 * 86_400_000, now)).toBe('Last backup: 5 days ago');
  });
});

describe('currentSemesterParts', () => {
  it('maps months to seasons', () => {
    expect(currentSemesterParts('2026-02-10')).toEqual({ season: 'Spring', year: '2026' });
    expect(currentSemesterParts('2026-06-01')).toEqual({ season: 'Summer', year: '2026' });
    expect(currentSemesterParts('2026-11-03')).toEqual({ season: 'Fall', year: '2026' });
  });
});
