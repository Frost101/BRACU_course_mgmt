import { describe, expect, it } from 'vitest';
import { addDays } from '@/lib/dates';
import { createAdjustmentsSchema, pasteAdjustmentsSchema, updateAdjustmentSchema } from './adjustments';

const today = new Date().toISOString().slice(0, 10);

const create = (date: unknown) => createAdjustmentsSchema.safeParse({
  courseId: 'c1',
  enrollmentIds: ['e1'],
  componentId: null,
  points: 2,
  reason: 'Bonus',
  date,
  visibleToStudent: true,
});

const update = (date: unknown) => updateAdjustmentSchema.safeParse({
  courseId: 'c1',
  adjustmentId: 'a1',
  componentId: null,
  points: -1,
  reason: 'Late',
  date,
  visibleToStudent: false,
});

const paste = (date: unknown) => pasteAdjustmentsSchema.safeParse({
  courseId: 'c1',
  componentId: null,
  defaultReason: 'Bonus',
  date,
  visibleToStudent: true,
  rows: [{ enrollmentId: 'e1', points: 1, reason: '' }],
});

describe('adjustment date validation', () => {
  it.each([create, update, paste])('accepts today and a past date', (parse) => {
    expect(parse(today).success).toBe(true);
    expect(parse('2026-10-04').success).toBe(true);
    expect(parse('2000-01-01').success).toBe(true);
  });

  it.each([create, update, paste])('rejects malformed, missing and impossible dates', (parse) => {
    for (const value of ['', 'tomorrow', '2026-13-01', '2026-02-30', '04/10/2026', undefined, 20261004]) {
      const result = parse(value);
      expect(result.success).toBe(false);
    }
    const result = parse('2026-02-30');
    expect(result.success ? '' : result.error.issues[0]?.message).toBe('Enter a valid date.');
  });

  it.each([create, update, paste])('rejects dates before 2000 or more than a year ahead', (parse) => {
    expect(parse('1999-12-31').success).toBe(false);
    expect(parse(addDays(today, 300)).success).toBe(true);
    expect(parse(addDays(today, 400)).success).toBe(false);
  });
});
