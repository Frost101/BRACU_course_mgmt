import { describe, expect, it } from 'vitest';
import { GRADING, adj, comp, enrollment, item } from './fixtures';
import { computeStudentResult, finalLetterOf } from './student';
import type { GradingConfig } from './types';

/** One component of weight 100 with one item of max 100, so the mark is the total. */
function totalFor(score: number, grading: GradingConfig = GRADING, adjustments = [adj('none', 0)]) {
  return computeStudentResult({
    enrollment: enrollment('e1'),
    components: [comp('c', { weight: 100, decimals: null })],
    items: [item('i', 'c', 100)],
    marks: { i: score },
    adjustments,
    grading,
    audience: 'staff',
  });
}

describe('computeStudentResult totals', () => {
  it('rounds the PLAN cases', () => {
    const cases: Array<[number, number, string]> = [
      [96.9975, 96.99, 'A'],
      [96.5, 96.5, 'A'],
      [96.49, 96, 'A'],
      [89.5, 90, 'A'],
      [84.5, 85, 'A-'],
      [49.5, 50, 'D-'],
      [49.49, 49, 'F'],
    ];
    for (const [t, rounded, letter] of cases) {
      const r = totalFor(t);
      expect([t, r.total, r.rounded, r.letter]).toEqual([t, t, rounded, letter]);
    }
  });

  it('floors to 2 decimals when roundTotal is false', () => {
    const r = totalFor(89.995, { ...GRADING, roundTotal: false });
    expect(r.rounded).toBe(89.99);
    expect(r.letter).toBe('A-');
  });

  it('reports grade points and suffix from the scale row', () => {
    expect(totalFor(86).gradePoints).toBe(3.7);
    expect(totalFor(86).suffix).toBe('MINUS');
    expect(totalFor(98).suffix).toBe('PLUS');
    expect(totalFor(76).suffix).toBe('PLAIN');
  });

  it('caps the total at 100 and floors it at 0 when capTotal is on', () => {
    const high = totalFor(50, GRADING, [adj('up', 70)]);
    expect([high.earned, high.total, high.letter]).toEqual([120, 100, 'A+']);
    const low = totalFor(10, GRADING, [adj('down', -30)]);
    expect([low.earned, low.total, low.letter]).toEqual([-20, 0, 'F']);
  });

  it('lets the total run past 100 when capTotal is off', () => {
    expect(totalFor(50, { ...GRADING, capTotal: false }, [adj('up', 70)]).total).toBe(120);
  });

  it('applies only total-level adjustments the audience can see', () => {
    const adjustments = [adj('a', -2), adj('b', 5, { visibleToStudent: false }), adj('c', 7, { componentId: 'c' }), adj('d', 9, { enrollmentId: 'other' })];
    const make = (audience: 'staff' | 'student') =>
      computeStudentResult({
        enrollment: enrollment('e1'),
        components: [comp('c', { weight: 100, capAtWeight: false })],
        items: [item('i', 'c', 100)],
        marks: { i: 50 },
        adjustments,
        grading: GRADING,
        audience,
      });
    expect(make('staff').totalAdjustment).toBe(3);
    expect(make('staff').total).toBe(60); // 50 + 7 component + 3 total
    expect(make('student').totalAdjustment).toBe(-2);
    expect(make('student').total).toBe(55);
  });

  it('processes components in position order', () => {
    const r = computeStudentResult({
      enrollment: enrollment('e1'),
      components: [comp('late', { position: 2 }), comp('early', { position: 1 })],
      items: [],
      marks: {},
      adjustments: [],
      grading: GRADING,
      audience: 'staff',
    });
    expect(r.components.map((c) => c.componentId)).toEqual(['early', 'late']);
  });

  it('sums possibleSoFar over components', () => {
    const r = computeStudentResult({
      enrollment: enrollment('e1'),
      components: [comp('a', { weight: 30 }), comp('b', { weight: 70, position: 1 })],
      items: [item('i', 'a', 10), item('j', 'b', 10, { published: false })],
      marks: { i: 10, j: 10 },
      adjustments: [],
      grading: GRADING,
      audience: 'student',
    });
    expect(r.possibleSoFar).toBe(30);
    expect(r.earned).toBe(30);
  });
});

describe('finalLetter', () => {
  it('prefers W, then a special grade, then the letter', () => {
    expect(finalLetterOf(enrollment('e', { status: 'withdrawn', specialGrade: 'I' }), 'B')).toBe('W');
    expect(finalLetterOf(enrollment('e', { specialGrade: 'I' }), 'B')).toBe('I');
    expect(finalLetterOf(enrollment('e', { specialGrade: 'P' }), 'B')).toBe('P');
    expect(finalLetterOf(enrollment('e'), 'B')).toBe('B');
  });

  it('is applied by computeStudentResult', () => {
    const r = computeStudentResult({
      enrollment: enrollment('e1', { specialGrade: 'I' }),
      components: [comp('c', { weight: 100 })],
      items: [item('i', 'c', 100)],
      marks: { i: 80 },
      adjustments: [],
      grading: GRADING,
      audience: 'staff',
    });
    expect([r.letter, r.finalLetter]).toEqual(['B+', 'I']);
  });
});
