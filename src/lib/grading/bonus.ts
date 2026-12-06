import { computeComponentScore, isAdjustmentVisible } from './component';
import { clean, roundHalfUp } from './round';
import type { Audience, GAdjustment, GComponent, GItem, MarkMap } from './types';

export type BonusTarget = {
  /** null for the course total. */
  componentId: string | null;
  /** Sum of the entered points. */
  points: number;
  /** What those points add to the course total, after weighting, the cap and decimals. */
  effect: number;
};

export type BonusSummary = { points: number; effect: number; targets: BonusTarget[] };

/**
 * Bonus and penalty points of one student, grouped by target in component order (course total last).
 * Points on a component are its own marks, so their effect is the change in the component score.
 */
export function summarizeBonus(input: {
  components: readonly GComponent[];
  items: readonly GItem[];
  marks: MarkMap;
  adjustments: readonly GAdjustment[];
  audience: Audience;
}): BonusSummary {
  const shown = input.adjustments.filter((a) => isAdjustmentVisible(a, input.audience));
  const items = [...input.items];
  const targets: BonusTarget[] = [];

  for (const component of input.components) {
    const own = shown.filter((a) => a.componentId === component.id);
    if (own.length === 0) continue;
    const score = (adjustments: GAdjustment[]) =>
      computeComponentScore({ component, items, marks: input.marks, adjustments, audience: input.audience }).score;
    targets.push({
      componentId: component.id,
      points: clean(own.reduce((acc, a) => acc + a.points, 0)),
      effect: roundHalfUp(clean(score(own) - score([])), 2),
    });
  }

  const total = shown.filter((a) => a.componentId === null);
  if (total.length > 0) {
    const points = clean(total.reduce((acc, a) => acc + a.points, 0));
    targets.push({ componentId: null, points, effect: points });
  }

  return {
    points: clean(targets.reduce((acc, t) => acc + t.points, 0)),
    effect: roundHalfUp(clean(targets.reduce((acc, t) => acc + t.effect, 0)), 2),
    targets,
  };
}
