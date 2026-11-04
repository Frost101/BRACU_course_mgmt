import { describe, expect, it } from 'vitest';
import { COURSE_TEMPLATES } from '../settings/templates';
import { GRADING, adj, enrollment } from './fixtures';
import { computeStudentResult } from './student';
import type { GComponent, GItem, MarkMap } from './types';

const template = COURSE_TEMPLATES.find((t) => t.id === 'bracu-theory');
if (!template) throw new Error('bracu-theory template is missing');

const components: GComponent[] = template.snapshot.components.map((c) => ({
  id: c.key,
  name: c.name,
  weight: c.weight,
  aggregation: c.aggregation,
  bestN: c.bestN,
  capAtWeight: c.capAtWeight,
  decimals: c.decimals,
  position: c.position,
}));

const items: GItem[] = template.snapshot.items.map((i) => ({
  id: i.key,
  componentId: i.componentKey,
  name: i.name,
  maxMarks: i.maxMarks,
  kind: i.kind,
  published: true,
  position: i.position,
}));

function result(marks: MarkMap, adjustments = [adj('x', 0)]) {
  return computeStudentResult({ enrollment: enrollment('e1'), components, items, marks, adjustments, grading: GRADING, audience: 'staff' });
}

function scoreOf(marks: MarkMap, componentId: string): number {
  return result(marks).components.find((c) => c.componentId === componentId)?.score ?? Number.NaN;
}

describe('default template parity with the sheet', () => {
  it('quiz: best 3 of 4', () => {
    expect(scoreOf({ 'quiz-1': 20, 'quiz-2': 18, 'quiz-3': 15 }, 'quiz')).toBe(13.25);
  });

  it('assignment: ROUND(sum / 4, 2)', () => {
    expect(scoreOf({ 'assignment-1': 9, 'assignment-2': 8.5 }, 'assignment')).toBe(4.38);
  });

  it('project: plain sum', () => {
    expect(scoreOf({ 'project-1': 2, 'project-2': 2.5, 'project-3': 9 }, 'project')).toBe(13.5);
  });

  it('midterm: ROUND(total * 25 / 30, 2)', () => {
    expect(scoreOf({ 'midterm-1': 10, 'midterm-2': 7.5, 'midterm-3': 6 }, 'midterm')).toBe(19.58);
  });

  it('final: ROUND((Q1+Q2+Q3+Grace) * 40 / 45, 2)', () => {
    expect(scoreOf({ 'final-1': 12, 'final-2': 15.5, 'final-3': 9, 'final-4': 2 }, 'final')).toBe(34.22);
  });

  it('final: 45 marks plus 2 grace is not capped at 40', () => {
    expect(scoreOf({ 'final-1': 13, 'final-2': 20, 'final-3': 12, 'final-4': 2 }, 'final')).toBe(41.78);
  });

  it('full marks give 100 and A+', () => {
    const full: MarkMap = Object.fromEntries(items.filter((i) => i.kind === 'regular').map((i) => [i.id, i.maxMarks]));
    const r = result(full);
    expect(r.total).toBe(100);
    expect(r.letter).toBe('A+');
    expect(r.gradePoints).toBe(4);
    expect(r.suffix).toBe('PLUS');
  });

  it('full marks plus grace stay at 100 because of capTotal', () => {
    const full: MarkMap = Object.fromEntries(items.map((i) => [i.id, i.maxMarks]));
    const r = result(full);
    expect(r.earned).toBe(101.78);
    expect(r.total).toBe(100);
    expect(r.letter).toBe('A+');
  });

  it('the 96.9975 case from the PLAN gives 96.99 and A', () => {
    const marks: MarkMap = {
      'quiz-1': 20,
      'quiz-2': 20,
      'quiz-3': 18.75,
      'assignment-1': 9,
      'assignment-2': 9,
      'project-1': 2,
      'project-2': 3,
      'project-3': 9.5,
      'midterm-1': 12,
      'midterm-2': 10,
      'midterm-3': 6.5,
      'final-1': 13,
      'final-2': 20,
      'final-3': 11.5,
    };
    const r = result(marks);
    expect(r.components.map((c) => c.score)).toEqual([14.6875, 4.5, 14.5, 23.75, 39.56]);
    expect(r.total).toBe(96.9975);
    expect(r.rounded).toBe(96.99);
    expect(r.letter).toBe('A');
    expect(r.suffix).toBe('PLAIN');
  });
});
