// Plain data the marks page passes to its client components.
import type { Aggregation, GAdjustment } from '@/lib/grading';

export type GridStudent = {
  enrollmentId: string;
  studentCode: string;
  name: string;
  serial: number | null;
  withdrawn: boolean;
};

export type GridItem = {
  id: string;
  name: string;
  maxMarks: number;
  kind: 'regular' | 'bonus';
  published: boolean;
};

export type GridComponent = {
  id: string;
  name: string;
  weight: number;
  aggregation: Aggregation;
  bestN: number | null;
  capAtWeight: boolean;
  decimals: number | null;
};

export type GridMark = { itemId: string; enrollmentId: string; score: number };

/** For "Fill from attendance": the course bands and the band index of each active student. */
export type AttendanceBands = {
  bands: Array<{ label: string; min: number }>;
  bandOf: Record<string, number | null>;
};

export type MarksWorkspaceProps = {
  courseId: string;
  /** For the switcher. */
  components: Array<{ id: string; name: string }>;
  component: GridComponent;
  items: GridItem[];
  /** Active students first in serial order, withdrawn students last. */
  students: GridStudent[];
  marks: GridMark[];
  /** Adjustments aimed at this component, so the live score matches the grades page. */
  adjustments: GAdjustment[];
  canManage: boolean;
  readOnly: boolean;
  attendance: AttendanceBands | null;
};
