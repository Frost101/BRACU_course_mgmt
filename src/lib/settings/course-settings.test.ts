import { describe, expect, it } from 'vitest';
import { courseSettingsSchema, DEFAULT_COURSE_SETTINGS, parseCourseSettings } from './course-settings';

const defaults = DEFAULT_COURSE_SETTINGS;

describe('defaults', () => {
  it('match PLAN section 5', () => {
    const a = defaults.attendance;
    expect(a.statuses.map((s) => [s.key, s.code, s.credit, s.exportValue, s.color])).toEqual([
      ['P', '1', 1, 1, '#2E8B57'],
      ['A', '0', 0, 0, '#1F2937'],
      ['L', 'L', 1, 1, '#D99A1E'],
      ['S', 'S', 1, 1, '#2563C0'],
    ]);
    expect(a).toMatchObject({ presentKey: 'P', absentKey: 'A', denominator: 'held', plannedClasses: null, roundingStep: 0.5, roundingMode: 'ceil', threshold: 70 });
    expect(a.bands.map((b) => [b.min, b.label, b.tone])).toEqual([
      [90, 'Very Good', 'good'],
      [80, 'Good', 'ok'],
      [70, 'Marginal', 'warn'],
      [0, 'Barred', 'bad'],
    ]);
    expect(a.note).toBe('You need at least 70% attendance in theory classes to sit the final exam.');
    expect(defaults.grading.scale.map((r) => `${r.letter}:${r.min}:${r.points}`)).toEqual([
      'A+:97:4', 'A:90:4', 'A-:85:3.7', 'B+:80:3.3', 'B:75:3', 'B-:70:2.7', 'C+:65:2.3', 'C:60:2', 'C-:57:1.7', 'D+:55:1.3', 'D:52:1', 'D-:50:0.7', 'F:0:0',
    ]);
    expect(defaults.grading).toMatchObject({ roundTotal: true, noBumpThresholds: [97], capTotal: true });
    expect(defaults.portal).toEqual({
      visible: true,
      showAttendance: true,
      showClassAverage: true,
      showRunningTotal: true,
      showGrade: false,
      showPredictor: true,
      showAdjustments: true,
      announcement: '',
    });
  });

  it('pass the strict schema unchanged', () => {
    expect(courseSettingsSchema.parse(defaults)).toEqual(defaults);
  });

  it('give an empty object back as the defaults, with fresh copies', () => {
    const parsed = courseSettingsSchema.parse({});
    expect(parsed).toEqual(defaults);
    expect(parsed.attendance.statuses).not.toBe(defaults.attendance.statuses);
  });
});

describe('parseCourseSettings with bad input', () => {
  it.each([[null], [undefined], [5], ['text'], [[]], [{}], [{ attendance: 'x', grading: 7, portal: null }]])('falls back to defaults for %j', (raw) => {
    expect(parseCourseSettings(raw)).toEqual(defaults);
  });

  it('returns a copy, not the shared defaults', () => {
    const parsed = parseCourseSettings(null);
    parsed.attendance.statuses.pop();
    expect(defaults.attendance.statuses).toHaveLength(4);
  });

  it('repairs field by field and keeps valid values', () => {
    const parsed = parseCourseSettings({
      attendance: { threshold: 75, roundingStep: 2, denominator: 'planned', plannedClasses: -3, note: 5 },
      grading: { roundTotal: 'yes', capTotal: false },
      portal: { showGrade: true, announcement: 'x'.repeat(3000), visible: 1 },
    });
    expect(parsed.attendance).toMatchObject({ threshold: 75, roundingStep: 0.5, denominator: 'planned', plannedClasses: null });
    expect(parsed.attendance.note).toBe(defaults.attendance.note);
    expect(parsed.grading).toMatchObject({ roundTotal: true, capTotal: false });
    expect(parsed.portal).toMatchObject({ showGrade: true, announcement: '', visible: true });
  });

  it('drops invalid and clashing statuses and keeps the rest', () => {
    const good = { key: 'P', code: 'p', label: 'Present', credit: 1, excludeFromTotal: false, exportValue: 1, color: '#112233' };
    const parsed = parseCourseSettings({
      attendance: {
        statuses: [
          good,
          { ...good, key: 'P' },
          { ...good, key: 'Q', code: 'P' },
          { ...good, key: 'B', code: 'toolong' },
          { ...good, key: 'C', code: 'c', color: 'red' },
          { ...good, key: 'D', code: 'd', credit: 2 },
          { ...good, key: 'A', code: 'a', credit: 0, exportValue: 0, label: 'Absent' },
          'junk',
        ],
        presentKey: 'P',
        absentKey: 'A',
      },
    });
    expect(parsed.attendance.statuses.map((s) => s.key)).toEqual(['P', 'A']);
    expect(parsed.attendance.presentKey).toBe('P');
  });

  it('falls back to the default statuses when none survive', () => {
    expect(parseCourseSettings({ attendance: { statuses: [{ key: '' }] } }).attendance.statuses).toEqual(defaults.attendance.statuses);
  });

  it('repairs presentKey and absentKey that do not exist', () => {
    const only = [
      { key: 'Y', code: 'y', label: 'Yes', credit: 1, excludeFromTotal: false, exportValue: 1, color: '#112233' },
      { key: 'N', code: 'n', label: 'No', credit: 0, excludeFromTotal: false, exportValue: 0, color: '#445566' },
    ];
    const parsed = parseCourseSettings({ attendance: { statuses: only, presentKey: 'P', absentKey: 'zzz' } });
    expect(parsed.attendance.presentKey).toBe('Y');
    expect(parsed.attendance.absentKey).toBe('N');
  });

  it('sorts bands and the scale by min descending and drops duplicate letters', () => {
    const parsed = parseCourseSettings({
      attendance: { bands: [{ min: 0, label: 'Low', tone: 'bad' }, { min: 50, label: 'High', tone: 'good' }, { min: 120, label: 'Bad', tone: 'good' }] },
      grading: {
        scale: [
          { letter: 'B', min: 60, points: 3 },
          { letter: 'A', min: 80, points: 4 },
          { letter: 'A', min: 90, points: 4 },
          { letter: 'F', min: 0, points: 0 },
          { letter: 'X', min: -5, points: 0 },
        ],
      },
    });
    expect(parsed.attendance.bands.map((b) => b.label)).toEqual(['High', 'Low']);
    expect(parsed.grading.scale.map((r) => r.letter)).toEqual(['A', 'B', 'F']);
    expect(parsed.grading.scale[0]?.min).toBe(80);
  });

  it('gives the same result as the strict schema for valid input', () => {
    const custom = {
      ...defaults,
      attendance: { ...defaults.attendance, threshold: 60, plannedClasses: 24, denominator: 'planned' as const },
      portal: { ...defaults.portal, announcement: 'Hello' },
    };
    expect(parseCourseSettings(custom)).toEqual(courseSettingsSchema.parse(custom));
  });
});

describe('courseSettingsSchema validation', () => {
  const withAttendance = (patch: Record<string, unknown>) => ({ ...defaults, attendance: { ...defaults.attendance, ...patch } });
  const status = (key: string, code: string, extra: Record<string, unknown> = {}) => ({
    key, code, label: key, credit: 1, excludeFromTotal: false, exportValue: 1, color: '#112233', ...extra,
  });

  it('rejects duplicate keys and codes ignoring case', () => {
    expect(courseSettingsSchema.safeParse(withAttendance({ statuses: [status('P', '1'), status('P', '2')] })).success).toBe(false);
    expect(courseSettingsSchema.safeParse(withAttendance({ statuses: [status('P', 'L'), status('A', 'l')] })).success).toBe(false);
  });

  it('rejects codes outside 1 to 3 letters or digits', () => {
    for (const code of ['', 'abcd', 'a-', 'é']) {
      expect(courseSettingsSchema.safeParse(withAttendance({ statuses: [status('P', code)], presentKey: 'P', absentKey: 'P' })).success).toBe(false);
    }
  });

  it('rejects a presentKey or absentKey that does not exist', () => {
    expect(courseSettingsSchema.safeParse(withAttendance({ presentKey: 'nope' })).success).toBe(false);
    expect(courseSettingsSchema.safeParse(withAttendance({ absentKey: 'nope' })).success).toBe(false);
  });

  it('rejects bad credit, color, threshold and scale values', () => {
    const bad = [
      withAttendance({ statuses: [status('P', '1', { credit: 1.5 })], absentKey: 'P' }),
      withAttendance({ statuses: [status('P', '1', { color: '#12345' })], absentKey: 'P' }),
      withAttendance({ threshold: 101 }),
      { ...defaults, grading: { ...defaults.grading, scale: [{ letter: 'A', min: 90, points: 4 }, { letter: 'A', min: 50, points: 3 }] } },
      { ...defaults, grading: { ...defaults.grading, scale: [{ letter: 'A', min: 101, points: 4 }] } },
    ];
    for (const value of bad) expect(courseSettingsSchema.safeParse(value).success).toBe(false);
  });

  it('sorts the scale and bands after parsing', () => {
    const parsed = courseSettingsSchema.parse({
      grading: { scale: [{ letter: 'F', min: 0, points: 0 }, { letter: 'A', min: 90, points: 4 }] },
      attendance: { bands: [{ min: 0, label: 'Low', tone: 'bad' }, { min: 70, label: 'OK', tone: 'ok' }] },
    });
    expect(parsed.grading.scale.map((r) => r.letter)).toEqual(['A', 'F']);
    expect(parsed.attendance.bands.map((b) => b.label)).toEqual(['OK', 'Low']);
  });
});
