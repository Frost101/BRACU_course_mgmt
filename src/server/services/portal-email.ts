import 'server-only';
import {
  appLink,
  EMAIL_NOT_SET_UP,
  emailLinksEnabled,
  isEmailConfigured,
  sendMany,
  type EmailKind,
  type OutgoingMessage,
} from '@/lib/email/mailer';
import type { EmailContent } from '@/lib/email/templates';
import { routes } from '@/lib/routes';
import type { SendRow } from '@/lib/validation/portal';

export const NO_LINKS = 'Email links are not set up. Set APP_URL.';

/** What a batch send needs to know about one enrollment. */
export type Recipient = { enrollmentId: string; studentId: string; studentCode: string; name: string; email: string | null; status: 'active' | 'withdrawn' };

/** Null when emails can go out, otherwise a short reason. */
export function sendingBlocker(): string | null {
  if (!isEmailConfigured()) return EMAIL_NOT_SET_UP;
  if (!emailLinksEnabled()) return NO_LINKS;
  return null;
}

/** The portal link students get in every email, or null when APP_URL is missing. */
export function portalLink(courseId: string): string | null {
  return appLink(routes.meCourse(courseId));
}

export type SendPlan = {
  /** One row per distinct id, in the order given. Rows waiting for a send start as failed. */
  rows: SendRow[];
  messages: OutgoingMessage[];
  /** For each message, the index of its row. */
  owners: number[];
};

/**
 * Decides who gets an email. Withdrawn students, students without an email and students the builder
 * refuses (it returns a reason instead of content) are skipped without contacting the mail server.
 */
export function planSends(
  ids: readonly string[],
  recipients: ReadonlyMap<string, Recipient>,
  build: (recipient: Recipient) => EmailContent | string,
): SendPlan {
  const unique = [...new Set(ids)];
  const rows: SendRow[] = [];
  const messages: OutgoingMessage[] = [];
  const owners: number[] = [];
  for (const id of unique) {
    const recipient = recipients.get(id);
    if (recipient === undefined) {
      rows.push({ enrollmentId: id, name: '', ok: false, error: 'Not found.', retryable: false, skipped: true });
      continue;
    }
    const skip = (reason: string) =>
      rows.push({ enrollmentId: id, name: recipient.name, ok: false, error: reason, retryable: false, skipped: true });
    if (recipient.status !== 'active') {
      skip('Withdrawn.');
      continue;
    }
    if (recipient.email === null) {
      skip('No email on file.');
      continue;
    }
    const built = build(recipient);
    if (typeof built === 'string') {
      skip(built);
      continue;
    }
    owners.push(rows.length);
    messages.push({ to: recipient.email, ...built, studentId: recipient.studentId });
    rows.push({ enrollmentId: id, name: recipient.name, ok: false, error: 'Not sent.', retryable: true });
  }
  return { rows, messages, owners };
}

/** Writes the outcome of each message into its row. */
export function applySendResults(
  plan: SendPlan,
  results: ReadonlyArray<{ ok: boolean; error?: string; retryable?: boolean }>,
): SendRow[] {
  const rows = plan.rows.map((row) => ({ ...row }));
  plan.owners.forEach((rowIndex, position) => {
    const row = rows[rowIndex];
    const result = results[position];
    if (row === undefined) return;
    if (result?.ok) {
      rows[rowIndex] = { enrollmentId: row.enrollmentId, name: row.name, ok: true };
    } else {
      rows[rowIndex] = {
        enrollmentId: row.enrollmentId,
        name: row.name,
        ok: false,
        error: result?.error ?? 'Could not send this email.',
        retryable: result?.retryable ?? false,
      };
    }
  });
  return rows;
}

export function countRows(rows: readonly SendRow[]): { sent: number; failed: number; skipped: number } {
  const skipped = rows.filter((r) => r.skipped === true).length;
  const sent = rows.filter((r) => r.ok).length;
  return { sent, skipped, failed: rows.length - sent - skipped };
}

/** Plans, sends and returns one row per recipient. */
export async function deliver(
  courseId: string,
  kind: EmailKind,
  ids: readonly string[],
  recipients: ReadonlyMap<string, Recipient>,
  build: (recipient: Recipient) => EmailContent | string,
): Promise<SendRow[]> {
  const plan = planSends(ids, recipients, build);
  const results = await sendMany(plan.messages, { courseId, kind });
  return applySendResults(plan, results);
}
