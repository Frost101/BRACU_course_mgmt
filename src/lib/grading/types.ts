export type Aggregation = 'sum' | 'average' | 'best_n';
export type Audience = 'staff' | 'student';

export type GComponent = {
  id: string;
  name: string;
  weight: number;
  aggregation: Aggregation;
  bestN: number | null;
  capAtWeight: boolean;
  decimals: number | null;
  position: number;
};

export type GItem = {
  id: string;
  componentId: string;
  name: string;
  maxMarks: number;
  kind: 'regular' | 'bonus';
  published: boolean;
  position: number;
};

export type GMark = { itemId: string; enrollmentId: string; score: number };

export type GAdjustment = {
  id: string;
  enrollmentId: string;
  componentId: string | null;
  points: number;
  visibleToStudent: boolean;
};

export type GEnrollment = {
  id: string;
  status: 'active' | 'withdrawn';
  specialGrade: 'I' | 'P' | null;
};

export type ScaleRow = { letter: string; min: number; points: number };

/** The grading part of the course settings. Structural, so CourseSettings['grading'] fits. */
export type GradingConfig = {
  scale: ScaleRow[];
  roundTotal: boolean;
  noBumpThresholds: number[];
  capTotal: boolean;
};

/** percent is 0 to 100, null when the mark is blank or the item has no max. */
export type ItemResult = {
  itemId: string;
  score: number | null;
  percent: number | null;
  counted: boolean;
};

export type ComponentResult = {
  componentId: string;
  weight: number;
  score: number;
  possibleSoFar: number;
  /** What this component's adjustments add to its score, after weighting (points are marks of the component). */
  adjustment: number;
  items: ItemResult[];
};

export type Suffix = 'PLUS' | 'MINUS' | 'PLAIN';

export type StudentResult = {
  enrollmentId: string;
  components: ComponentResult[];
  /** Sum of component scores plus total-level adjustments, before capTotal. */
  earned: number;
  possibleSoFar: number;
  totalAdjustment: number;
  /** t in PLAN 6: capped and cleaned, never rounded. */
  total: number;
  rounded: number;
  letter: string;
  gradePoints: number;
  suffix: Suffix;
  finalLetter: string;
};

export type Stat = {
  avg: number | null;
  min: number | null;
  max: number | null;
  median: number | null;
  count: number;
};

export type CourseResults = {
  results: Record<string, StudentResult>;
  itemStats: Record<string, Stat>;
  componentStats: Record<string, Stat>;
  totalStats: Stat;
  /** percent is 0 to 100, null when nobody has a letter. */
  distribution: Array<{ letter: string; count: number; percent: number | null }>;
  specialCounts: { W: number; I: number; P: number };
  withLetterCount: number;
};

export type MarkMap = Record<string, number>;
