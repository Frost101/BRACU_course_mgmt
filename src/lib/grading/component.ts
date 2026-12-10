import { clean, roundHalfUp } from './round';
import type {
  Audience,
  ComponentResult,
  GAdjustment,
  GComponent,
  GItem,
  ItemResult,
  MarkMap,
} from './types';

export type ComponentScoreInput = {
  component: GComponent;
  /** Items of any component; the ones of this component are picked here. */
  items: GItem[];
  marks: MarkMap;
  /** Adjustments of this one student. Total-level ones (componentId null) are ignored here. */
  adjustments: GAdjustment[];
  audience: Audience;
};

type Base = { base: number; possibleSoFar: number; items: ItemResult[] };

const byPosition = (a: GItem, b: GItem) => a.position - b.position;

function isVisible(item: GItem, audience: Audience): boolean {
  return audience === 'staff' || item.published;
}

/** A blank mark on a visible item counts as 0. */
function scoreOf(item: GItem, marks: MarkMap): number {
  return marks[item.id] ?? 0;
}

function itemResult(item: GItem, marks: MarkMap, counted: boolean): ItemResult {
  const score = marks[item.id] ?? null;
  const percent = score === null || item.maxMarks <= 0 ? null : clean((score * 100) / item.maxMarks);
  return { itemId: item.id, score, percent, counted };
}

function ratio(item: GItem, marks: MarkMap): number {
  return item.maxMarks > 0 ? scoreOf(item, marks) / item.maxMarks : 0;
}

function sumBase(weight: number, regular: GItem[], visible: GItem[], bonus: GItem[], marks: MarkMap): Base {
  const items = [...visible, ...bonus].sort(byPosition).map((i) => itemResult(i, marks, true));
  const maxAll = regular.reduce((acc, i) => acc + i.maxMarks, 0);
  if (regular.length === 0 || maxAll <= 0) return { base: 0, possibleSoFar: 0, items };
  const earned = [...visible, ...bonus].reduce((acc, i) => acc + scoreOf(i, marks), 0);
  const maxVisible = visible.reduce((acc, i) => acc + i.maxMarks, 0);
  return { base: (weight * earned) / maxAll, possibleSoFar: (weight * maxVisible) / maxAll, items };
}

function averageBase(weight: number, regular: GItem[], visible: GItem[], marks: MarkMap): Base {
  const items = visible.map((i) => itemResult(i, marks, true));
  if (regular.length === 0) return { base: 0, possibleSoFar: 0, items };
  const ratios = visible.reduce((acc, i) => acc + ratio(i, marks), 0);
  return {
    base: (weight * ratios) / regular.length,
    possibleSoFar: (weight * visible.length) / regular.length,
    items,
  };
}

function bestNBase(component: GComponent, regular: GItem[], visible: GItem[], marks: MarkMap): Base {
  if (regular.length === 0) {
    return { base: 0, possibleSoFar: 0, items: visible.map((i) => itemResult(i, marks, false)) };
  }
  // N is never clamped to the item count: "best 3" with 2 items created still divides by 3.
  const n = Math.max(1, component.bestN ?? regular.length);
  const k = Math.min(n, visible.length);
  // Array.prototype.sort is stable, so ties keep the position order.
  const ranked = [...visible].sort((a, b) => ratio(b, marks) - ratio(a, marks));
  const counted = new Set(ranked.slice(0, k).map((i) => i.id));
  const topSum = ranked.slice(0, k).reduce((acc, i) => acc + ratio(i, marks), 0);
  return {
    base: (component.weight * topSum) / n,
    possibleSoFar: (component.weight * k) / n,
    items: visible.map((i) => itemResult(i, marks, counted.has(i.id))),
  };
}

function aggregate(component: GComponent, own: GItem[], audience: Audience, marks: MarkMap): Base {
  const regular = own.filter((i) => i.kind === 'regular');
  const visible = regular.filter((i) => isVisible(i, audience));
  switch (component.aggregation) {
    case 'sum': {
      const bonus = own.filter((i) => i.kind === 'bonus' && isVisible(i, audience));
      return sumBase(component.weight, regular, visible, bonus, marks);
    }
    case 'average':
      return averageBase(component.weight, regular, visible, marks);
    case 'best_n':
      return bestNBase(component, regular, visible, marks);
  }
}

/** A component without regular items, or whose regular items have no marks to give, scores 0. */
function baseFor(component: GComponent, own: GItem[], audience: Audience, marks: MarkMap): Base {
  const result = aggregate(component, own, audience, marks);
  const regular = own.filter((i) => i.kind === 'regular');
  const maxAll = regular.reduce((acc, i) => acc + i.maxMarks, 0);
  return regular.length === 0 || maxAll <= 0 ? { ...result, base: 0, possibleSoFar: 0 } : result;
}

/**
 * The raw marks a component is out of, so points added to it can be weighted like its items. Sum and
 * average: the total of the regular items' max marks. Best N: N times the average max mark (best 3 of
 * 4 quizzes out of 20 is out of 60, which the sheet divides by 4 for a weight of 15). Zero without
 * regular items.
 */
export function componentOutOf(component: GComponent, regular: GItem[]): number {
  const maxAll = regular.reduce((acc, i) => acc + i.maxMarks, 0);
  if (regular.length === 0 || maxAll <= 0) return 0;
  if (component.aggregation === 'best_n') {
    const n = Math.max(1, component.bestN ?? regular.length);
    return (n * maxAll) / regular.length;
  }
  return maxAll;
}

export function isAdjustmentVisible(adjustment: GAdjustment, audience: Audience): boolean {
  return audience === 'staff' || adjustment.visibleToStudent;
}

function componentPoints(input: ComponentScoreInput): number {
  return clean(
    input.adjustments
      .filter((a) => a.componentId === input.component.id && isAdjustmentVisible(a, input.audience))
      .reduce((acc, a) => acc + a.points, 0),
  );
}

export type ComponentMarks = {
  /** Marks before weighting, adjustment points included. */
  earned: number;
  /** What the component is out of in its own marks (see componentOutOf). */
  outOf: number;
  /** The adjustment points inside `earned`. */
  points: number;
};

/**
 * The component in its own marks, before weighting: earned * weight / outOf is the score before the
 * cap and rounding. Sum: the item marks, bonus items included. Average and best N: the counted
 * ratios times the average max mark, which is the plain total of the counted marks when every item
 * has the same max. Null when the component has no regular items with marks to give.
 */
export function computeComponentMarks(input: ComponentScoreInput): ComponentMarks | null {
  const { component, marks, audience } = input;
  const own = input.items.filter((i) => i.componentId === component.id);
  const regular = own.filter((i) => i.kind === 'regular');
  const outOf = componentOutOf(component, regular);
  if (outOf <= 0) return null;
  const visible = regular.filter((i) => isVisible(i, audience));
  const averageMax = regular.reduce((acc, i) => acc + i.maxMarks, 0) / regular.length;
  let base = 0;
  switch (component.aggregation) {
    case 'sum':
      base = own.filter((i) => isVisible(i, audience)).reduce((acc, i) => acc + scoreOf(i, marks), 0);
      break;
    case 'average':
      base = visible.reduce((acc, i) => acc + ratio(i, marks), 0) * averageMax;
      break;
    case 'best_n': {
      const n = Math.max(1, component.bestN ?? regular.length);
      const best = visible.map((i) => ratio(i, marks)).sort((a, b) => b - a).slice(0, n);
      base = best.reduce((acc, r) => acc + r, 0) * averageMax;
      break;
    }
  }
  const points = componentPoints(input);
  return { earned: clean(base + points), outOf: clean(outOf), points };
}

export function computeComponentScore(input: ComponentScoreInput): ComponentResult {
  const { component, marks, audience } = input;
  const own = input.items.filter((i) => i.componentId === component.id).sort(byPosition);
  const { base, possibleSoFar, items } = baseFor(component, own, audience, marks);

  // Points on a component are marks of that component, so they are weighted like its items: +2 on
  // best 3 of 4 quizzes out of 20 (weight 15) adds 2 * 15 / 60 = 0.5. Without items they count as is.
  const points = componentPoints(input);
  const outOf = componentOutOf(component, own.filter((i) => i.kind === 'regular'));
  const adjustment = outOf > 0 ? clean((points * component.weight) / outOf) : points;

  const raw = base + adjustment;
  const clamped = component.capAtWeight ? Math.min(Math.max(raw, 0), component.weight) : Math.max(raw, 0);
  const score = component.decimals === null ? clean(clamped) : roundHalfUp(clamped, component.decimals);

  return {
    componentId: component.id,
    weight: component.weight,
    score,
    possibleSoFar: clean(possibleSoFar),
    adjustment,
    items,
  };
}
