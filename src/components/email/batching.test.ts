import { describe, expect, it } from 'vitest';
import type { SendRow } from '@/lib/validation/portal';
import { budgetProblem, chunk, mergeRows, planRecipients, plural, retryIds, summarize, unsentRows } from './batching';
import type { PortalStudent } from './types';

const student = (id: string, over: Partial<PortalStudent> = {}): PortalStudent => ({
  enrollmentId: id,
  code: `C${id}`,
  name: `Student ${id}`,
  hasEmail: true,
  hasPassword: false,
  ...over,
});

describe('chunk', () => {
  it('splits into parts of 8 by default', () => {
    const parts = chunk(Array.from({ length: 19 }, (_, i) => i));
    expect(parts.map((p) => p.length)).toEqual([8, 8, 3]);
  });
  it('returns nothing for an empty list or a bad size', () => {
    expect(chunk([])).toEqual([]);
    expect(chunk([1, 2], 0)).toEqual([]);
  });
});

describe('budgetProblem', () => {
  it('allows a run that fits', () => {
    expect(budgetProblem(10, 10)).toBeNull();
    expect(budgetProblem(0, 0)).toBeNull();
  });
  it('blocks a run larger than what is left', () => {
    expect(budgetProblem(11, 10)).toContain('only 10 are left');
    expect(budgetProblem(1, 0)).toContain('No emails are left');
  });
});

describe('planRecipients', () => {
  const all = [
    student('1'),
    student('2', { hasPassword: true }),
    student('3', { hasEmail: false }),
    student('4', { hasEmail: false, hasPassword: true }),
  ];
  it('missing keeps students without a password and lists those without an email', () => {
    const plan = planRecipients(all, 'missing');
    expect(plan.recipients).toEqual(['1']);
    expect(plan.skipped).toEqual([{ name: 'Student 3', reason: 'No email on file.' }]);
  });
  it('selected keeps only the ticked students', () => {
    const plan = planRecipients(all, 'selected', new Set(['2', '4']));
    expect(plan.recipients).toEqual(['2']);
    expect(plan.skipped.map((s) => s.name)).toEqual(['Student 4']);
  });
  it('all keeps everyone with an email', () => {
    const plan = planRecipients(all, 'all');
    expect(plan.recipients).toEqual(['1', '2']);
    expect(plan.skipped).toHaveLength(2);
  });
});

describe('results', () => {
  const rows: SendRow[] = [
    { enrollmentId: 'a', name: 'A', ok: true },
    { enrollmentId: 'b', name: 'B', ok: false, error: 'Try later.', retryable: true },
    { enrollmentId: 'c', name: 'C', ok: false, error: 'Rejected.', retryable: false },
    { enrollmentId: 'd', name: 'D', ok: false, error: 'No email on file.', retryable: false, skipped: true },
  ];
  it('summarizes sent, failed and skipped', () => {
    expect(summarize(rows)).toEqual({ sent: 1, failed: 2, skipped: 1, total: 4 });
  });
  it('retries only retryable failures', () => {
    expect(retryIds(rows)).toEqual(['b']);
  });
  it('merges a retry over the old rows in place', () => {
    const merged = mergeRows(rows, [{ enrollmentId: 'b', name: 'B', ok: true }]);
    expect(merged.map((r) => r.ok)).toEqual([true, true, false, false]);
    expect(merged.map((r) => r.enrollmentId)).toEqual(['a', 'b', 'c', 'd']);
  });
  it('builds rows for ids a stopped run did not reach', () => {
    const out = unsentRows(['x', 'y'], new Map([['x', 'X']]), 'Not sent.');
    expect(out).toEqual([
      { enrollmentId: 'x', name: 'X', ok: false, error: 'Not sent.', retryable: true },
      { enrollmentId: 'y', name: '', ok: false, error: 'Not sent.', retryable: true },
    ]);
  });
});

describe('plural', () => {
  it('uses the singular for one', () => {
    expect(plural(1, 'student')).toBe('1 student');
    expect(plural(2, 'student')).toBe('2 students');
    expect(plural(0, 'class', 'classes')).toBe('0 classes');
  });
});
