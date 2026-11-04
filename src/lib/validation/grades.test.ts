import { describe, expect, it } from 'vitest';
import { setSpecialGradeSchema } from './grades';

describe('setSpecialGradeSchema', () => {
  it('accepts I, P and null', () => {
    for (const grade of ['I', 'P', null]) {
      expect(setSpecialGradeSchema.safeParse({ courseId: 'c1', enrollmentId: 'e1', grade }).success).toBe(true);
    }
  });
  it('refuses W, F, empty text and missing ids', () => {
    for (const grade of ['W', 'F', '', 'i']) {
      expect(setSpecialGradeSchema.safeParse({ courseId: 'c1', enrollmentId: 'e1', grade }).success).toBe(false);
    }
    expect(setSpecialGradeSchema.safeParse({ courseId: '', enrollmentId: 'e1', grade: null }).success).toBe(false);
    expect(setSpecialGradeSchema.safeParse({ courseId: 'c1', grade: null }).success).toBe(false);
  });
});
