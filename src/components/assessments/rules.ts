// Plain-text descriptions of a component's rule. Client-safe, shared with the marks page.
import { fmt } from '@/lib/format';
import type { Aggregation } from '@/lib/grading';

export type RuleInput = {
  weight: number;
  aggregation: Aggregation;
  bestN: number | null;
  capAtWeight: boolean;
  decimals: number | null;
};

/** 'Best 3 of 4', 'Total of marks', 'Average of items'. */
export function ruleText(rule: Pick<RuleInput, 'aggregation' | 'bestN'>, regularCount: number): string {
  switch (rule.aggregation) {
    case 'sum':
      return 'Total of marks';
    case 'average':
      return 'Average of items';
    case 'best_n': {
      const n = rule.bestN ?? Math.max(regularCount, 1);
      return `Best ${n} of ${regularCount}`;
    }
  }
}

export function capText(rule: Pick<RuleInput, 'weight' | 'capAtWeight'>): string {
  return rule.capAtWeight ? `Capped at ${fmt(rule.weight)}` : 'Not capped';
}

export function roundingText(decimals: number | null): string {
  if (decimals === null) return 'No rounding';
  return decimals === 0
    ? 'Rounded to whole numbers'
    : `Rounded to ${decimals} ${decimals === 1 ? 'decimal' : 'decimals'}`;
}

/** The full line shown under a component name. */
export function ruleSummary(rule: RuleInput, regularCount: number): string {
  return `${ruleText(rule, regularCount)}. ${capText(rule)}. ${roundingText(rule.decimals)}.`;
}

/** Warning when Best N asks for more regular items than exist, otherwise null. */
export function bestNWarning(rule: Pick<RuleInput, 'aggregation' | 'bestN'>, regularCount: number): string | null {
  if (rule.aggregation !== 'best_n' || rule.bestN === null || rule.bestN <= regularCount) return null;
  return `Best ${rule.bestN} needs ${rule.bestN} items, ${regularCount} exist. Create all planned ${rule.bestN === 1 ? 'item' : 'items'} now and publish them later.`;
}

/** Sum of the weights, free of float noise. */
export function weightTotal(weights: readonly number[]): number {
  return Math.round(weights.reduce((sum, weight) => sum + weight, 0) * 100) / 100;
}

/** A bonus item needs a Total of marks component with at least one regular item. */
export function bonusAllowed(aggregation: Aggregation, otherRegularItems: number): boolean {
  return aggregation === 'sum' && otherRegularItems > 0;
}
