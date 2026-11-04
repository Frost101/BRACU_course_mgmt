import { EMAIL_BATCH_SIZE, type SendRow } from '@/lib/validation/portal';
import type { PortalStudent } from './types';

/** Splits a list into parts of at most `size`. */
export function chunk<T>(values: readonly T[], size: number = EMAIL_BATCH_SIZE): T[][] {
  const parts: T[][] = [];
  if (size < 1) return parts;
  for (let start = 0; start < values.length; start += size) parts.push(values.slice(start, start + size));
  return parts;
}

/** A message when the run is larger than what is left of the daily budget, otherwise null. */
export function budgetProblem(count: number, remaining: number): string | null {
  if (count <= remaining) return null;
  if (remaining <= 0) return 'No emails are left today. The limit resets as older emails pass 24 hours.';
  return `This run needs ${count} emails and only ${remaining} are left today. Select fewer students.`;
}

export type RecipientPlan = {
  /** Enrollment ids to send to. */
  recipients: string[];
  /** Students left out, with the reason. */
  skipped: Array<{ name: string; reason: string }>;
};

export type RecipientScope = 'missing' | 'selected' | 'all';

/**
 * Who gets an email. `missing` keeps students without a password, `selected` keeps the ticked ones
 * and `all` keeps everyone. Students without an email are always listed as skipped.
 */
export function planRecipients(
  students: readonly PortalStudent[],
  scope: RecipientScope,
  selected: ReadonlySet<string> = new Set(),
): RecipientPlan {
  const recipients: string[] = [];
  const skipped: Array<{ name: string; reason: string }> = [];
  for (const student of students) {
    if (scope === 'missing' && student.hasPassword) continue;
    if (scope === 'selected' && !selected.has(student.enrollmentId)) continue;
    if (!student.hasEmail) {
      skipped.push({ name: student.name, reason: 'No email on file.' });
      continue;
    }
    recipients.push(student.enrollmentId);
  }
  return { recipients, skipped };
}

export type RunSummary = { sent: number; failed: number; skipped: number; total: number };

export function summarize(rows: readonly SendRow[]): RunSummary {
  const skipped = rows.filter((row) => row.skipped === true).length;
  const sent = rows.filter((row) => row.ok).length;
  return { sent, skipped, failed: rows.length - sent - skipped, total: rows.length };
}

/** Failed rows worth trying again. Skipped rows and permanent failures stay as they are. */
export function retryIds(rows: readonly SendRow[]): string[] {
  return rows.filter((row) => !row.ok && row.skipped !== true && row.retryable === true).map((row) => row.enrollmentId);
}

/** Replaces rows by enrollment id and keeps the original order. New ids go to the end. */
export function mergeRows(previous: readonly SendRow[], update: readonly SendRow[]): SendRow[] {
  const next = new Map(update.map((row) => [row.enrollmentId, row]));
  const merged = previous.map((row) => next.get(row.enrollmentId) ?? row);
  const known = new Set(previous.map((row) => row.enrollmentId));
  for (const row of update) if (!known.has(row.enrollmentId)) merged.push(row);
  return merged;
}

/** Rows for ids a stopped run never reached, so they can be retried. */
export function unsentRows(ids: readonly string[], names: ReadonlyMap<string, string>, reason: string): SendRow[] {
  return ids.map((id) => ({ enrollmentId: id, name: names.get(id) ?? '', ok: false, error: reason, retryable: true }));
}

export function plural(count: number, one: string, many: string = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}
