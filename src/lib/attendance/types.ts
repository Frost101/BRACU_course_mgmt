export type BandTone = 'good' | 'ok' | 'warn' | 'bad';

export type AttendanceStatus = {
  key: string;
  code: string;
  label: string;
  /** 0 to 1 */
  credit: number;
  excludeFromTotal: boolean;
  exportValue: 0 | 1;
  color: string;
};

export type AttendanceBand = { min: number; label: string; tone: BandTone };

/** The attendance part of the course settings. Structural, so CourseSettings['attendance'] fits. */
export type AttendanceConfig = {
  statuses: AttendanceStatus[];
  presentKey: string;
  absentKey: string;
  denominator: 'held' | 'planned';
  plannedClasses: number | null;
  roundingStep: number;
  roundingMode: 'ceil' | 'round' | 'floor';
  threshold: number;
  bands: AttendanceBand[];
};

export type ASession = { id: string; date: string; label: string; counts: boolean; position: number };
export type ARecord = { sessionId: string; enrollmentId: string; statusKey: string };
export type AEnrollment = { id: string; status: 'active' | 'withdrawn' };

export type StudentAttendance = {
  enrollmentId: string;
  credit: number;
  denominator: number;
  rawPercent: number | null;
  percent: number | null;
  band: { label: string; tone: BandTone } | null;
  belowThreshold: boolean;
  /** One entry per configured status key (0 when unused) plus any unknown key found in records. */
  countsByStatus: Record<string, number>;
  /** Held sessions without a record for this student. */
  unmarked: number;
  heldCount: number;
  excludedCount: number;
  plannedTotal: number | null;
  canStillMiss: number | null;
};

export type AttendanceResult = {
  students: Record<string, StudentAttendance>;
  heldSessionIds: string[];
  sessionStats: Record<string, { present: number; marked: number }>;
  averagePercent: number | null;
};
