import 'server-only';
import { and, eq, inArray } from 'drizzle-orm';
import { generateStudentPassword, hashPassword } from '@/lib/auth/password';
import { auditStmt, audit } from '@/lib/audit';
import { getDb } from '@/lib/db';
import { authSessions, courses, enrollments, students } from '@/lib/db/schema';
import { runBatch, type Stmt } from '@/lib/db/writes';
import { appLink, isEmailConfigured, sendMany, type OutgoingMessage } from '@/lib/email/mailer';
import { renderStudentEmail } from '@/lib/email-templates/render';
import { routes } from '@/lib/routes';
import { loadEmailTemplates } from './email-templates';

export const MAX_CREDENTIAL_BATCH = 10;

/** Safe to show to the teacher: the message is plain text written here. */
export class CredentialsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CredentialsError';
  }
}

export type IssuedPassword = {
  enrollmentId: string;
  studentId: string;
  studentCode: string;
  name: string;
  email: string | null;
  password: string;
};

export type CredentialsActor = { staffId: string | null };

export type CredentialsEmailResult = {
  enrollmentId: string;
  studentCode: string;
  to: string;
  ok: boolean;
  error?: string;
  retryable?: boolean;
};

function actorOf(actor: CredentialsActor) {
  return { actorType: actor.staffId === null ? ('system' as const) : ('staff' as const), actorId: actor.staffId };
}

/**
 * Generates a new password for each enrollment (at most 10), stores the hash, ends that student's
 * sessions and audits it, all in one batch. The plain passwords are returned once and never stored or logged.
 */
export async function issueStudentPasswords(
  courseId: string,
  enrollmentIds: string[],
  actor: CredentialsActor,
): Promise<IssuedPassword[]> {
  const ids = [...new Set(enrollmentIds)];
  if (ids.length === 0) return [];
  if (ids.length > MAX_CREDENTIAL_BATCH) {
    throw new CredentialsError(`Issue passwords for at most ${MAX_CREDENTIAL_BATCH} students at a time.`);
  }

  const db = getDb();
  const rows = await db
    .select({
      enrollmentId: enrollments.id,
      studentId: students.id,
      studentCode: students.studentCode,
      name: students.name,
      email: students.email,
    })
    .from(enrollments)
    .innerJoin(students, eq(students.id, enrollments.studentId))
    .where(and(eq(enrollments.courseId, courseId), inArray(enrollments.id, ids)));
  if (rows.length !== ids.length) throw new CredentialsError('Some of these students are not in this course.');

  const byId = new Map(rows.map((row) => [row.enrollmentId, row]));
  const issued: IssuedPassword[] = [];
  for (const id of ids) {
    const row = byId.get(id);
    if (row) issued.push({ ...row, password: generateStudentPassword() });
  }
  const hashes = await Promise.all(issued.map((item) => hashPassword(item.password)));

  const now = new Date();
  const studentIds = issued.map((item) => item.studentId);
  const stmts: Stmt[] = issued.map((item, index) =>
    db
      .update(students)
      .set({ passwordHash: hashes[index] ?? '', passwordSetAt: now, mustChangePassword: false })
      .where(eq(students.id, item.studentId)),
  );
  stmts.push(db.delete(authSessions).where(and(eq(authSessions.userType, 'student'), inArray(authSessions.userId, studentIds))));
  stmts.push(
    auditStmt(db, {
      courseId,
      ...actorOf(actor),
      action: 'credentials.issue',
      summary: JSON.stringify({ count: issued.length, students: issued.map((item) => item.studentCode) }),
    }),
  );
  await runBatch(db, stmts);
  return issued;
}

/**
 * Emails each student their login. Needs SMTP and APP_URL. Students without an email get a failed
 * result. Results come back in the order of `issued`.
 */
export async function sendCredentialsEmails(
  courseId: string,
  issued: IssuedPassword[],
  actor: CredentialsActor,
): Promise<CredentialsEmailResult[]> {
  const failAll = (error: string): CredentialsEmailResult[] =>
    issued.map((item) => ({
      enrollmentId: item.enrollmentId,
      studentCode: item.studentCode,
      to: item.email ?? '',
      ok: false,
      error,
      retryable: false,
    }));

  const link = appLink(routes.home());
  if (!isEmailConfigured()) return failAll('Email is not set up.');
  if (link === null) return failAll('Email links are not set up. Set APP_URL.');

  const course = (await getDb().select().from(courses).where(eq(courses.id, courseId)).limit(1))[0];
  if (!course) throw new CredentialsError('This course was not found.');
  const templates = await loadEmailTemplates();

  const messages: OutgoingMessage[] = [];
  const owners: number[] = [];
  const results: CredentialsEmailResult[] = issued.map((item) => ({
    enrollmentId: item.enrollmentId,
    studentCode: item.studentCode,
    to: item.email ?? '',
    ok: false,
    error: 'No email on file.',
    retryable: false,
  }));
  issued.forEach((item, index) => {
    if (item.email === null) return;
    const content = renderStudentEmail(
      {
        kind: 'credentials',
        name: item.name,
        studentCode: item.studentCode,
        course: { code: course.code, title: course.title, section: course.section, semester: course.semester },
        facultyName: course.facultyName,
        link,
        email: item.email,
        password: item.password,
      },
      templates,
    );
    messages.push({ to: item.email, ...content, studentId: item.studentId });
    owners.push(index);
  });

  const sent = await sendMany(messages, { courseId, kind: 'credentials' });
  sent.forEach((result, position) => {
    const index = owners[position];
    const base = index === undefined ? undefined : results[index];
    if (index === undefined || base === undefined) return;
    results[index] = { ...base, ok: result.ok, error: result.error, retryable: result.retryable };
  });

  await audit({
    courseId,
    ...actorOf(actor),
    action: 'credentials.email',
    summary: JSON.stringify({
      sent: results.filter((r) => r.ok).length,
      failed: results.filter((r) => !r.ok).length,
    }),
  });
  return results;
}
