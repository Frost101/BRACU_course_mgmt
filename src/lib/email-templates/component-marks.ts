// Client-safe and pure. Turns one component of the student view into the marks email for that component.
import type { MarksBreakdown } from './render';

/** The parts of a StudentView component the email needs. */
export type ComponentMarksSource = {
  name: string;
  weight: number;
  score: number;
  aggregation: 'sum' | 'average' | 'best_n';
  bestN: number | null;
  raw: { earned: number; outOf: number; points: number } | null;
  items: Array<{ name: string; maxMarks: number; kind: 'regular' | 'bonus'; score: number | null }>;
};

export type ComponentMarksEmail = { itemName: string; score: number; max: number; breakdown: MarksBreakdown };

/**
 * Item rows (a bonus item only when the student has a mark on it), then the total before weighting and
 * the weighted score. When the component is out of its weight the weighted line would repeat the total,
 * so it is left out. {mark} and {max} in the template get the total.
 */
export function componentMarksEmail(part: ComponentMarksSource): ComponentMarksEmail {
  const { raw } = part;
  const label = part.aggregation === 'best_n' && part.bestN !== null ? `Total (best ${part.bestN})` : 'Total';
  const sameAsWeight = raw !== null && Math.abs(raw.outOf - part.weight) < 0.005;
  return {
    itemName: part.name,
    score: raw === null ? part.score : raw.earned,
    max: raw === null ? part.weight : raw.outOf,
    breakdown: {
      items: part.items
        .filter((item) => item.kind === 'regular' || item.score !== null)
        .map((item) => ({ item: item.name, score: item.score, max: item.maxMarks })),
      points: raw?.points ?? 0,
      total: raw === null ? null : { label, score: raw.earned, max: raw.outOf },
      weighted: sameAsWeight ? null : { score: part.score, max: part.weight },
    },
  };
}
