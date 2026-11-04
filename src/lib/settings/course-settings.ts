import { z } from 'zod';
import type { AttendanceBand, AttendanceStatus } from '../attendance/types';
import type { ScaleRow } from '../grading/types';

export type AttendanceSettings = {
  statuses: AttendanceStatus[];
  presentKey: string;
  absentKey: string;
  denominator: 'held' | 'planned';
  plannedClasses: number | null;
  roundingStep: 0 | 0.5 | 1;
  roundingMode: 'ceil' | 'round' | 'floor';
  threshold: number;
  bands: AttendanceBand[];
  note: string;
};

export type GradingSettings = {
  scale: ScaleRow[];
  roundTotal: boolean;
  noBumpThresholds: number[];
  capTotal: boolean;
};

export type PortalSettings = {
  visible: boolean;
  showAttendance: boolean;
  showClassAverage: boolean;
  showRunningTotal: boolean;
  showGrade: boolean;
  showPredictor: boolean;
  showAdjustments: boolean;
  announcement: string;
};

export type CourseSettings = {
  version: 1;
  attendance: AttendanceSettings;
  grading: GradingSettings;
  portal: PortalSettings;
};

export const DEFAULT_COURSE_SETTINGS: CourseSettings = {
  version: 1,
  attendance: {
    statuses: [
      { key: 'P', code: '1', label: 'Present', credit: 1, excludeFromTotal: false, exportValue: 1, color: '#2E8B57' },
      { key: 'A', code: '0', label: 'Absent', credit: 0, excludeFromTotal: false, exportValue: 0, color: '#1F2937' },
      { key: 'L', code: 'L', label: 'Late', credit: 1, excludeFromTotal: false, exportValue: 1, color: '#D99A1E' },
      { key: 'S', code: 'S', label: 'Considered', credit: 1, excludeFromTotal: false, exportValue: 1, color: '#2563C0' },
    ],
    presentKey: 'P',
    absentKey: 'A',
    denominator: 'held',
    plannedClasses: null,
    roundingStep: 0.5,
    roundingMode: 'ceil',
    threshold: 70,
    bands: [
      { min: 90, label: 'Very Good', tone: 'good' },
      { min: 80, label: 'Good', tone: 'ok' },
      { min: 70, label: 'Marginal', tone: 'warn' },
      { min: 0, label: 'Barred', tone: 'bad' },
    ],
    note: 'You need at least 70% attendance in theory classes to sit the final exam.',
  },
  grading: {
    scale: [
      { letter: 'A+', min: 97, points: 4.0 },
      { letter: 'A', min: 90, points: 4.0 },
      { letter: 'A-', min: 85, points: 3.7 },
      { letter: 'B+', min: 80, points: 3.3 },
      { letter: 'B', min: 75, points: 3.0 },
      { letter: 'B-', min: 70, points: 2.7 },
      { letter: 'C+', min: 65, points: 2.3 },
      { letter: 'C', min: 60, points: 2.0 },
      { letter: 'C-', min: 57, points: 1.7 },
      { letter: 'D+', min: 55, points: 1.3 },
      { letter: 'D', min: 52, points: 1.0 },
      { letter: 'D-', min: 50, points: 0.7 },
      { letter: 'F', min: 0, points: 0.0 },
    ],
    roundTotal: true,
    noBumpThresholds: [97],
    capTotal: true,
  },
  portal: {
    visible: true,
    showAttendance: true,
    showClassAverage: true,
    showRunningTotal: true,
    showGrade: false,
    showPredictor: true,
    showAdjustments: true,
    announcement: '',
  },
};

const D = DEFAULT_COURSE_SETTINGS;
const MAX_STATUSES = 12;
const MAX_BANDS = 8;
const MAX_SCALE_ROWS = 30;

const percentNumber = z.number().min(0).max(100);

export const attendanceStatusSchema = z.object({
  key: z.string().regex(/^[A-Za-z0-9_-]{1,20}$/, 'Use letters, digits, - or _ (up to 20).'),
  code: z.string().regex(/^[A-Za-z0-9]{1,3}$/, 'Use 1 to 3 letters or digits.'),
  label: z.string().trim().min(1).max(40),
  credit: z.number().min(0).max(1),
  excludeFromTotal: z.boolean(),
  exportValue: z.union([z.literal(0), z.literal(1)]),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Use a color like #2E8B57.'),
});

export const attendanceBandSchema = z.object({
  min: percentNumber,
  label: z.string().trim().min(1).max(40),
  tone: z.enum(['good', 'ok', 'warn', 'bad']),
});

export const scaleRowSchema = z.object({
  letter: z.string().trim().min(1).max(4),
  min: percentNumber,
  points: z.number().min(0).max(10),
});

function sortByMinDesc<T extends { min: number }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => b.min - a.min);
}

const statusesField = z
  .array(attendanceStatusSchema)
  .min(1)
  .max(MAX_STATUSES)
  .superRefine((statuses, ctx) => {
    const keys = new Set<string>();
    const codes = new Set<string>();
    statuses.forEach((status, index) => {
      if (keys.has(status.key)) ctx.addIssue({ code: 'custom', message: 'Status keys must be unique.', path: [index, 'key'] });
      const code = status.code.toLowerCase();
      if (codes.has(code)) ctx.addIssue({ code: 'custom', message: 'Codes must be unique.', path: [index, 'code'] });
      keys.add(status.key);
      codes.add(code);
    });
  });

const bandsField = z.array(attendanceBandSchema).min(1).max(MAX_BANDS).transform(sortByMinDesc);

const scaleField = z
  .array(scaleRowSchema)
  .min(1)
  .max(MAX_SCALE_ROWS)
  .superRefine((scale, ctx) => {
    const letters = new Set<string>();
    scale.forEach((row, index) => {
      if (letters.has(row.letter)) ctx.addIssue({ code: 'custom', message: 'Letters must be unique.', path: [index, 'letter'] });
      letters.add(row.letter);
    });
  })
  .transform(sortByMinDesc);

const stepField = z.union([z.literal(0), z.literal(0.5), z.literal(1)]);
const denominatorField = z.enum(['held', 'planned']);
const modeField = z.enum(['ceil', 'round', 'floor']);
const plannedField = z.number().int().min(1).max(500).nullable();
const noteField = z.string().max(500);
const noBumpField = z.array(percentNumber).max(10);
const announcementField = z.string().max(2000);
const keyField = z.string().min(1);

const fresh = <T>(value: T) => () => structuredClone(value);

export const attendanceSettingsSchema = z
  .object({
    statuses: statusesField.default(fresh(D.attendance.statuses)),
    presentKey: keyField.default(D.attendance.presentKey),
    absentKey: keyField.default(D.attendance.absentKey),
    denominator: denominatorField.default(D.attendance.denominator),
    plannedClasses: plannedField.default(D.attendance.plannedClasses),
    roundingStep: stepField.default(D.attendance.roundingStep),
    roundingMode: modeField.default(D.attendance.roundingMode),
    threshold: percentNumber.default(D.attendance.threshold),
    bands: bandsField.default(fresh(D.attendance.bands)),
    note: noteField.default(D.attendance.note),
  })
  .superRefine((settings, ctx) => {
    const keys = new Set(settings.statuses.map((s) => s.key));
    if (!keys.has(settings.presentKey)) ctx.addIssue({ code: 'custom', message: 'Pick an existing status.', path: ['presentKey'] });
    if (!keys.has(settings.absentKey)) ctx.addIssue({ code: 'custom', message: 'Pick an existing status.', path: ['absentKey'] });
  });

export const gradingSettingsSchema = z.object({
  scale: scaleField.default(fresh(D.grading.scale)),
  roundTotal: z.boolean().default(D.grading.roundTotal),
  noBumpThresholds: noBumpField.default(fresh(D.grading.noBumpThresholds)),
  capTotal: z.boolean().default(D.grading.capTotal),
});

export const portalSettingsSchema = z.object({
  visible: z.boolean().default(D.portal.visible),
  showAttendance: z.boolean().default(D.portal.showAttendance),
  showClassAverage: z.boolean().default(D.portal.showClassAverage),
  showRunningTotal: z.boolean().default(D.portal.showRunningTotal),
  showGrade: z.boolean().default(D.portal.showGrade),
  showPredictor: z.boolean().default(D.portal.showPredictor),
  showAdjustments: z.boolean().default(D.portal.showAdjustments),
  announcement: announcementField.default(D.portal.announcement),
});

export const courseSettingsSchema = z.object({
  version: z.literal(1).default(1),
  attendance: attendanceSettingsSchema.default(fresh(D.attendance)),
  grading: gradingSettingsSchema.default(fresh(D.grading)),
  portal: portalSettingsSchema.default(fresh(D.portal)),
}) satisfies z.ZodType<CourseSettings>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The parsed value when valid, otherwise a copy of the fallback. */
function pick<T>(schema: z.ZodType<T>, value: unknown, fallback: T): T {
  const result = schema.safeParse(value);
  return result.success ? result.data : structuredClone(fallback);
}

/** Keeps the valid elements of a list. `accept` can drop elements that clash with earlier ones. */
function pickList<T>(
  schema: z.ZodType<T>,
  raw: unknown,
  limit: number,
  accept: (item: T, kept: T[]) => boolean = () => true,
): T[] {
  const kept: T[] = [];
  for (const element of Array.isArray(raw) ? raw : []) {
    const result = schema.safeParse(element);
    if (result.success && accept(result.data, kept) && kept.length < limit) kept.push(result.data);
  }
  return kept;
}

function repairStatuses(raw: unknown): AttendanceStatus[] {
  const statuses = pickList(
    attendanceStatusSchema,
    raw,
    MAX_STATUSES,
    (s, kept) => !kept.some((k) => k.key === s.key || k.code.toLowerCase() === s.code.toLowerCase()),
  );
  return statuses.length > 0 ? statuses : structuredClone(D.attendance.statuses);
}

function repairBands(raw: unknown): AttendanceBand[] {
  const bands = pickList(attendanceBandSchema, raw, MAX_BANDS);
  return bands.length > 0 ? sortByMinDesc(bands) : structuredClone(D.attendance.bands);
}

function repairScale(raw: unknown): ScaleRow[] {
  const scale = pickList(scaleRowSchema, raw, MAX_SCALE_ROWS, (row, kept) => !kept.some((k) => k.letter === row.letter));
  return scale.length > 0 ? sortByMinDesc(scale) : structuredClone(D.grading.scale);
}

function repairKey(value: unknown, statuses: AttendanceStatus[], preferred: string, fallback: AttendanceStatus | undefined): string {
  const exists = (key: unknown): key is string => typeof key === 'string' && statuses.some((s) => s.key === key);
  if (exists(value)) return value;
  if (exists(preferred)) return preferred;
  return fallback?.key ?? statuses[0]?.key ?? preferred;
}

function parseAttendance(raw: unknown): AttendanceSettings {
  const source = isRecord(raw) ? raw : {};
  const a = D.attendance;
  const statuses = repairStatuses(source.statuses);
  return {
    statuses,
    presentKey: repairKey(source.presentKey, statuses, a.presentKey, statuses.find((s) => s.credit === 1)),
    absentKey: repairKey(source.absentKey, statuses, a.absentKey, statuses.find((s) => s.credit === 0)),
    denominator: pick(denominatorField, source.denominator, a.denominator),
    plannedClasses: pick(plannedField, source.plannedClasses, a.plannedClasses),
    roundingStep: pick(stepField, source.roundingStep, a.roundingStep),
    roundingMode: pick(modeField, source.roundingMode, a.roundingMode),
    threshold: pick(percentNumber, source.threshold, a.threshold),
    bands: repairBands(source.bands),
    note: pick(noteField, source.note, a.note),
  };
}

function parseGrading(raw: unknown): GradingSettings {
  const source = isRecord(raw) ? raw : {};
  const g = D.grading;
  return {
    scale: repairScale(source.scale),
    roundTotal: pick(z.boolean(), source.roundTotal, g.roundTotal),
    noBumpThresholds: pick(noBumpField, source.noBumpThresholds, g.noBumpThresholds),
    capTotal: pick(z.boolean(), source.capTotal, g.capTotal),
  };
}

function parsePortal(raw: unknown): PortalSettings {
  const source = isRecord(raw) ? raw : {};
  const p = D.portal;
  const flag = (value: unknown, fallback: boolean) => pick(z.boolean(), value, fallback);
  return {
    visible: flag(source.visible, p.visible),
    showAttendance: flag(source.showAttendance, p.showAttendance),
    showClassAverage: flag(source.showClassAverage, p.showClassAverage),
    showRunningTotal: flag(source.showRunningTotal, p.showRunningTotal),
    showGrade: flag(source.showGrade, p.showGrade),
    showPredictor: flag(source.showPredictor, p.showPredictor),
    showAdjustments: flag(source.showAdjustments, p.showAdjustments),
    announcement: pick(announcementField, source.announcement, p.announcement),
  };
}

/** Never throws. Invalid or missing parts fall back to the defaults, field by field. */
export function parseCourseSettings(raw: unknown): CourseSettings {
  const source = isRecord(raw) ? raw : {};
  return {
    version: 1,
    attendance: parseAttendance(source.attendance),
    grading: parseGrading(source.grading),
    portal: parsePortal(source.portal),
  };
}
