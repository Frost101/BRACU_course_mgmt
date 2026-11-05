import { describe, expect, it } from 'vitest';
import { applySendResults, countRows, planSends, type Recipient } from './portal-email';

const recipient = (id: string, over: Partial<Recipient> = {}): Recipient => ({
  enrollmentId: id,
  studentId: `stu-${id}`,
  studentCode: `2430${id}`,
  name: `Student ${id}`,
  email: `${id}@example.edu`,
  status: 'active',
  ...over,
});

const content = { subject: 'Subject', html: '<p>Hi</p>', text: 'Hi' };

describe('planSends', () => {
  const map = new Map<string, Recipient>([
    ['a', recipient('a')],
    ['b', recipient('b', { email: null })],
    ['c', recipient('c', { status: 'withdrawn' })],
    ['d', recipient('d')],
  ]);

  it('skips withdrawn students, missing emails, unknown ids and refused builds', () => {
    const plan = planSends(['a', 'b', 'c', 'd', 'zzz', 'a'], map, (r) => (r.enrollmentId === 'd' ? 'Not below the limit.' : content));
    expect(plan.messages.map((m) => m.to)).toEqual(['a@example.edu']);
    expect(plan.messages[0]?.studentId).toBe('stu-a');
    expect(plan.rows.map((r) => [r.enrollmentId, r.skipped ?? false, r.error])).toEqual([
      ['a', false, 'Not sent.'],
      ['b', true, 'No email on file.'],
      ['c', true, 'Withdrawn.'],
      ['d', true, 'Not below the limit.'],
      ['zzz', true, 'Not found.'],
    ]);
    expect(plan.owners).toEqual([0]);
  });

  it('writes send outcomes into the right rows', () => {
    const plan = planSends(['a', 'b', 'd'], map, () => content);
    const rows = applySendResults(plan, [
      { ok: true },
      { ok: false, error: 'The mail server asked to try again later.', retryable: true },
    ]);
    expect(rows).toEqual([
      { enrollmentId: 'a', name: 'Student a', ok: true },
      { enrollmentId: 'b', name: 'Student b', ok: false, error: 'No email on file.', retryable: false, skipped: true },
      { enrollmentId: 'd', name: 'Student d', ok: false, error: 'The mail server asked to try again later.', retryable: true },
    ]);
    expect(countRows(rows)).toEqual({ sent: 1, failed: 1, skipped: 1 });
  });

  it('marks a message with no result as failed rather than sent', () => {
    const plan = planSends(['a'], map, () => content);
    expect(applySendResults(plan, [])[0]).toMatchObject({ ok: false, retryable: false });
  });
});
