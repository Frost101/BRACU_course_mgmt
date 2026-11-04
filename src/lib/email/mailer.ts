import 'server-only';
import { and, eq, gt, sql } from 'drizzle-orm';
import { createTransport } from 'nodemailer';
import { getDb } from '@/lib/db';
import { emailLog, type EmailLogInsert } from '@/lib/db/schema';
import { runBatch } from '@/lib/db/writes';
import { getEnv } from '@/lib/env';
import { newId } from '@/lib/ids';

export type EmailKind = EmailLogInsert['kind'];

export type OutgoingMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  studentId?: string | null;
  attachments?: Array<{ filename: string; content: Uint8Array; contentType: string }>;
};

export type SendResult = { to: string; ok: boolean; error?: string; retryable?: boolean };
export type SendMeta = { courseId: string | null; kind: EmailKind };

const DAY_MS = 24 * 60 * 60 * 1000;

export const EMAIL_NOT_SET_UP = 'Email is not set up.';
export const EMAIL_LIMIT_REACHED = 'Daily email limit reached.';

export function isEmailConfigured(): boolean {
  return getEnv().smtp !== null;
}

/** Links in emails need a public base URL. Without one, emails that carry links are disabled. */
export function emailLinksEnabled(): boolean {
  return getEnv().appUrl !== null;
}

/** APP_URL joined with a path. Never built from request headers. */
export function appLink(path: string): string | null {
  const base = getEnv().appUrl;
  if (base === null) return null;
  return `${base.replace(/\/+$/, '')}${path.startsWith('/') ? path : `/${path}`}`;
}

export async function emailBudget(): Promise<{ limit: number; sent: number; remaining: number }> {
  const limit = getEnv().emailDailyLimit;
  const since = new Date(Date.now() - DAY_MS);
  const rows = await getDb()
    .select({ n: sql<number>`count(*)` })
    .from(emailLog)
    .where(and(eq(emailLog.status, 'sent'), gt(emailLog.createdAt, since)));
  const sent = Number(rows[0]?.n ?? 0);
  return { limit, sent, remaining: Math.max(0, limit - sent) };
}

const CONNECTION_CODES = new Set([
  'ECONNECTION',
  'ESOCKET',
  'ETIMEDOUT',
  'ECONNRESET',
  'ECONNREFUSED',
  'EDNS',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
]);

type Classified = { error: string; retryable: boolean; connection: boolean };

function readField(error: unknown, field: 'code' | 'responseCode' | 'originalCode'): string | number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const value: unknown = Reflect.get(error, field);
  return typeof value === 'string' || typeof value === 'number' ? value : undefined;
}

/** Short, safe text for the log and the UI. The raw SMTP reply can hold addresses and server details. */
export function classifyMailError(error: unknown): Classified {
  const responseCode = readField(error, 'responseCode');
  const code = readField(error, 'code');
  const originalCode = readField(error, 'originalCode');
  if (code === 'EAUTH' || responseCode === 535 || responseCode === 534) {
    return { error: 'The mail server refused the sign-in. Check the SMTP settings.', retryable: false, connection: false };
  }
  if (typeof responseCode === 'number') {
    if (responseCode >= 400 && responseCode < 500) {
      return { error: 'The mail server asked to try again later.', retryable: true, connection: false };
    }
    return { error: 'The mail server rejected this message.', retryable: false, connection: false };
  }
  const connectionCode = [code, originalCode].find((c) => typeof c === 'string' && CONNECTION_CODES.has(c));
  if (connectionCode !== undefined) {
    return { error: 'Could not reach the mail server.', retryable: true, connection: true };
  }
  return { error: 'Could not send this email.', retryable: false, connection: false };
}

/**
 * Sends in sequence over one pooled connection. Messages beyond the daily budget fail without
 * contacting SMTP. Every message that was tried writes one email_log row.
 */
export async function sendMany(messages: OutgoingMessage[], meta: SendMeta): Promise<SendResult[]> {
  if (messages.length === 0) return [];
  const { smtp } = getEnv();
  if (smtp === null) {
    return messages.map((message) => ({ to: message.to, ok: false, error: EMAIL_NOT_SET_UP, retryable: false }));
  }

  const { remaining } = await emailBudget();
  const results: SendResult[] = [];
  const logs: EmailLogInsert[] = [];
  const transporter = createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: { user: smtp.user, pass: smtp.pass },
    pool: true,
    maxConnections: 1,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  });

  const record = (message: OutgoingMessage, failure: Classified | null) => {
    results.push(
      failure === null
        ? { to: message.to, ok: true }
        : { to: message.to, ok: false, error: failure.error, retryable: failure.retryable },
    );
    logs.push({
      id: newId(),
      courseId: meta.courseId,
      studentId: message.studentId ?? null,
      toEmail: message.to,
      kind: meta.kind,
      subject: message.subject,
      status: failure === null ? 'sent' : 'failed',
      error: failure === null ? null : failure.error,
      createdAt: new Date(),
    });
  };

  try {
    let connectionFailure: Classified | null = null;
    for (const [index, message] of messages.entries()) {
      if (index >= remaining) {
        results.push({ to: message.to, ok: false, error: EMAIL_LIMIT_REACHED, retryable: false });
        continue;
      }
      if (connectionFailure !== null) {
        // The server is unreachable. Do not wait for a timeout on every remaining message.
        record(message, connectionFailure);
        continue;
      }
      try {
        await transporter.sendMail({
          from: smtp.from,
          to: message.to,
          subject: message.subject,
          html: message.html,
          text: message.text,
          attachments: message.attachments?.map((a) => ({
            filename: a.filename,
            content: Buffer.from(a.content),
            contentType: a.contentType,
          })),
        });
        record(message, null);
      } catch (error) {
        const failure = classifyMailError(error);
        if (failure.connection) connectionFailure = failure;
        record(message, failure);
      }
    }
  } finally {
    transporter.close();
    try {
      await runBatch(
        getDb(),
        logs.map((row) => getDb().insert(emailLog).values(row)),
      );
    } catch (error) {
      console.error('Email log write failed', error);
    }
  }
  return results;
}

/** One-message wrapper around sendMany. */
export async function sendMail(message: OutgoingMessage, meta: SendMeta): Promise<SendResult> {
  const [result] = await sendMany([message], meta);
  return result ?? { to: message.to, ok: false, error: 'Could not send this email.', retryable: false };
}
