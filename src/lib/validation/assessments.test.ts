import { describe, expect, it } from 'vitest';
import { createComponentSchema, createItemSchema } from './assessments';
import { saveMarksBatchSchema } from './marks';

const base = {
  courseId: 'c1',
  name: 'Quiz',
  weight: 15,
  aggregation: 'best_n' as const,
  bestN: 3,
  capAtWeight: true,
  decimals: null,
};

describe('component schema', () => {
  it('accepts a valid best_n component', () => {
    expect(createComponentSchema.safeParse(base).success).toBe(true);
  });
  it('drops N for other rules', () => {
    const parsed = createComponentSchema.safeParse({ ...base, aggregation: 'sum' });
    expect(parsed.success && parsed.data.bestN).toBe(null);
  });
  it('requires N from 1 to 50 for best_n', () => {
    expect(createComponentSchema.safeParse({ ...base, bestN: null }).success).toBe(false);
    expect(createComponentSchema.safeParse({ ...base, bestN: 0 }).success).toBe(false);
    expect(createComponentSchema.safeParse({ ...base, bestN: 51 }).success).toBe(false);
  });
  it('limits weight, name and decimals', () => {
    expect(createComponentSchema.safeParse({ ...base, weight: 101 }).success).toBe(false);
    expect(createComponentSchema.safeParse({ ...base, weight: -1 }).success).toBe(false);
    expect(createComponentSchema.safeParse({ ...base, name: '' }).success).toBe(false);
    expect(createComponentSchema.safeParse({ ...base, name: 'x'.repeat(81) }).success).toBe(false);
    expect(createComponentSchema.safeParse({ ...base, decimals: 3 }).success).toBe(false);
  });
});

describe('item schema', () => {
  const item = {
    courseId: 'c1',
    componentId: 'k1',
    name: 'Quiz 1',
    maxMarks: 20,
    kind: 'regular' as const,
    coTag: null,
    date: null,
  };
  it('accepts a valid item and blanks', () => {
    expect(createItemSchema.safeParse(item).success).toBe(true);
    const parsed = createItemSchema.safeParse({ ...item, coTag: '  ', date: '' });
    expect(parsed.success && [parsed.data.coTag, parsed.data.date]).toEqual([null, null]);
  });
  it('limits max marks and date', () => {
    expect(createItemSchema.safeParse({ ...item, maxMarks: 0 }).success).toBe(false);
    expect(createItemSchema.safeParse({ ...item, maxMarks: 1001 }).success).toBe(false);
    expect(createItemSchema.safeParse({ ...item, date: '2026-13-40' }).success).toBe(false);
    expect(createItemSchema.safeParse({ ...item, date: '2026-10-04' }).success).toBe(true);
  });
});

describe('saveMarksBatch schema', () => {
  it('allows up to 5000 changes', () => {
    const change = { itemId: 'i', enrollmentId: 'e', score: 1 };
    expect(
      saveMarksBatchSchema.safeParse({ courseId: 'c', changes: Array.from({ length: 5000 }, () => change) }).success,
    ).toBe(true);
    expect(
      saveMarksBatchSchema.safeParse({ courseId: 'c', changes: Array.from({ length: 5001 }, () => change) }).success,
    ).toBe(false);
  });
  it('accepts null scores and rejects NaN', () => {
    expect(
      saveMarksBatchSchema.safeParse({ courseId: 'c', changes: [{ itemId: 'i', enrollmentId: 'e', score: null }] })
        .success,
    ).toBe(true);
    expect(
      saveMarksBatchSchema.safeParse({
        courseId: 'c',
        changes: [{ itemId: 'i', enrollmentId: 'e', score: Number.NaN }],
      }).success,
    ).toBe(false);
  });
});
