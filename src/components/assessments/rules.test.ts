import { describe, expect, it } from 'vitest';
import { bestNWarning, bonusAllowed, capText, roundingText, ruleSummary, ruleText, weightTotal } from './rules';

describe('rule text', () => {
  it('names each rule', () => {
    expect(ruleText({ aggregation: 'sum', bestN: null }, 3)).toBe('Total of marks');
    expect(ruleText({ aggregation: 'average', bestN: null }, 3)).toBe('Average of items');
    expect(ruleText({ aggregation: 'best_n', bestN: 3 }, 4)).toBe('Best 3 of 4');
  });
  it('describes cap and rounding', () => {
    expect(capText({ weight: 15, capAtWeight: true })).toBe('Capped at 15');
    expect(capText({ weight: 40, capAtWeight: false })).toBe('Not capped');
    expect(roundingText(null)).toBe('No rounding');
    expect(roundingText(0)).toBe('Rounded to whole numbers');
    expect(roundingText(1)).toBe('Rounded to 1 decimal');
    expect(roundingText(2)).toBe('Rounded to 2 decimals');
  });
  it('builds the summary line', () => {
    expect(ruleSummary({ weight: 15, aggregation: 'best_n', bestN: 3, capAtWeight: true, decimals: null }, 4)).toBe(
      'Best 3 of 4. Capped at 15. No rounding.',
    );
  });
});

describe('bestNWarning', () => {
  it('warns when N exceeds the regular items', () => {
    expect(bestNWarning({ aggregation: 'best_n', bestN: 3 }, 2)).toBe(
      'Best 3 needs 3 items, 2 exist. Create all planned items now and publish them later.',
    );
  });
  it('stays quiet otherwise', () => {
    expect(bestNWarning({ aggregation: 'best_n', bestN: 3 }, 3)).toBeNull();
    expect(bestNWarning({ aggregation: 'sum', bestN: null }, 0)).toBeNull();
  });
});

describe('helpers', () => {
  it('sums weights without float noise', () => {
    expect(weightTotal([0.1, 0.2, 99.7])).toBe(100);
    expect(weightTotal([])).toBe(0);
  });
  it('allows bonus only in sum components with a regular item', () => {
    expect(bonusAllowed('sum', 1)).toBe(true);
    expect(bonusAllowed('sum', 0)).toBe(false);
    expect(bonusAllowed('average', 3)).toBe(false);
  });
});
