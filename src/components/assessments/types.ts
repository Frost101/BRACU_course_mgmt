// Plain data the assessments page passes to its client components.
import type { Aggregation } from '@/lib/grading';

export type ItemRowData = {
  id: string;
  name: string;
  maxMarks: number;
  kind: 'regular' | 'bonus';
  coTag: string | null;
  date: string | null;
  published: boolean;
  /** Marks entered on this item. */
  markCount: number;
  /** Active students with no mark on this regular item (0 for bonus items). */
  missingCount: number;
  /** Lowest, average and highest of the marks entered by active students, null when there are none. */
  stats: { min: number; avg: number; max: number } | null;
};

export type ComponentCardData = {
  id: string;
  name: string;
  weight: number;
  aggregation: Aggregation;
  bestN: number | null;
  capAtWeight: boolean;
  decimals: number | null;
  items: ItemRowData[];
  /** Bonus entries (adjustments) aimed at this component. They move to the course total on delete. */
  bonusEntryCount: number;
};

export type ComponentFormValues = {
  name: string;
  weight: number;
  aggregation: Aggregation;
  bestN: number | null;
  capAtWeight: boolean;
  decimals: number | null;
};
