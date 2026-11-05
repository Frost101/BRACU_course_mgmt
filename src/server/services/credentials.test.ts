import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { verifyPassword } from '@/lib/auth/password';
import { addCourse, addStudent, pointAppAtDb, restoreApp, snapshotEnv } from '@/lib/auth/test-kit';
import { appSettings, auditLog, authSessions, emailLog, enrollments, students } from '@/lib/db/schema';
import { newId } from '@/lib/ids';
import { createTestDb, type TestDb } from '@/test/db';
import { issueStudentPasswords, sendCredentialsEmails, CredentialsError } from './credentials';

const mail = vi.hoisted(() => ({ sendMail: vi.fn<(options: Record<string, unknown>) => Promise<unknown>>(), close: vi.fn<() => void>() }));

vi.mock('nodemailer', () => ({
  createTransport: () => ({ sendMail: mail.sendMail, close: mail.close }),
}));

const SMTP = { SMTP_HOST: 'smtp.example.test', SMTP_USER: 'portal@example.test', SMTP_PASS: 'fake-pass', APP_URL: 'https://portal.example.test' };
const ENV_NAMES = ['DATABASE_URL', 'TURSO_DATABASE_URL', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_PORT', 'SMTP_FROM', 'APP_URL', 'EMAIL_DAILY_LIMIT', 'VERCEL_PROJECT_PRODUCTION_URL'];

describe('credentials service', () => {
  let testDb: TestDb;
  const previous = snapshotEnv(ENV_NAMES);

  function configure(withEmail: boolean, extra: Record<string, string> = {}) {
    for (const name of ENV_NAMES.slice(2)) delete process.env[name];
    pointAppAtDb(testDb.url, withEmail ? { ...SMTP, ...extra } : extra);
  }

  async function enroll(courseId: string, overrides: Parameters<typeof addStudent>[1] = {}) {
    const student = await addStudent(testDb.db, overrides);
    const enrollmentId = newId();
    await testDb.db.insert(enrollments).values({ id: enrollmentId, courseId, studentId: student.id, serial: null, status: 'active', specialGrade: null, note: null, createdAt: new Date() });
    return { student, enrollmentId };
  }

  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => {
    await testDb.cleanup();
  });
  beforeEach(async () => {
    mail.sendMail.mockReset();
    mail.sendMail.mockResolvedValue({});
    mail.close.mockReset();
    await testDb.db.delete(emailLog);
    await testDb.db.delete(appSettings);
    await testDb.db.delete(auditLog);
    await testDb.db.delete(authSessions);
    await testDb.db.delete(enrollments);
    await testDb.db.delete(students);
    configure(true);
  });
  afterEach(() => {
    restoreApp(previous);
  });

  describe('issueStudentPasswords', () => {
    it('generates, stores and returns a working password for each enrollment', async () => {
      const course = await addCourse(testDb.db);
      const a = await enroll(course.id, { studentCode: '24300001', name: 'Ayesha Rahman', email: 'ayesha@example.test' });
      const b = await enroll(course.id, { studentCode: '24300002', name: 'Imran Chowdhury', email: null });
      const issued = await issueStudentPasswords(course.id, [a.enrollmentId, b.enrollmentId], { staffId: null });

      expect(issued).toHaveLength(2);
      expect(issued[0]).toMatchObject({ enrollmentId: a.enrollmentId, studentId: a.student.id, studentCode: '24300001', name: 'Ayesha Rahman', email: 'ayesha@example.test' });
      expect(issued[1]).toMatchObject({ studentCode: '24300002', email: null });
      for (const item of issued) expect(item.password).toMatch(/^[a-hj-km-np-z]{5}-[2-9]{5}$/);
      expect(issued[0]?.password).not.toBe(issued[1]?.password);

      for (const item of issued) {
        const row = (await testDb.db.select().from(students).where(eq(students.id, item.studentId)))[0];
        expect(row?.passwordHash).toMatch(/^scrypt\$16384\$8\$5\$/);
        expect(row?.passwordHash).not.toContain(item.password);
        expect(row?.passwordSetAt).toBeInstanceOf(Date);
        expect(row?.mustChangePassword).toBe(false);
        expect(await verifyPassword(item.password, row?.passwordHash)).toBe(true);
      }
    });

    it('replaces an old password and ends only that student sessions', async () => {
      const course = await addCourse(testDb.db);
      const a = await enroll(course.id, { passwordHash: 'old-hash' });
      const b = await enroll(course.id);
      const now = new Date();
      const base = { userType: 'student' as const, expiresAt: new Date(Date.now() + 3600_000), createdAt: now, lastSeenAt: now };
      await testDb.db.insert(authSessions).values([
        { ...base, id: newId(), userId: a.student.id },
        { ...base, id: newId(), userId: a.student.id },
        { ...base, id: newId(), userId: b.student.id },
      ]);
      await issueStudentPasswords(course.id, [a.enrollmentId], { staffId: null });
      const rows = await testDb.db.select().from(authSessions);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.userId).toBe(b.student.id);
      const row = (await testDb.db.select().from(students).where(eq(students.id, a.student.id)))[0];
      expect(row?.passwordHash).not.toBe('old-hash');
    });

    it('audits with student codes only and never the passwords', async () => {
      const course = await addCourse(testDb.db);
      const a = await enroll(course.id, { studentCode: '24300003' });
      const [issued] = await issueStudentPasswords(course.id, [a.enrollmentId], { staffId: null });
      const rows = await testDb.db.select().from(auditLog).where(eq(auditLog.action, 'credentials.issue'));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ courseId: course.id, actorType: 'system', actorId: null });
      expect(rows[0]?.summary).toContain('24300003');
      expect(rows[0]?.summary).not.toContain(issued?.password ?? 'x');
      expect(rows[0]?.summary).not.toContain('scrypt');
    });

    it('rejects more than 10 enrollments and writes nothing', async () => {
      const course = await addCourse(testDb.db);
      const ids: string[] = [];
      for (let i = 0; i < 11; i += 1) ids.push((await enroll(course.id)).enrollmentId);
      await expect(issueStudentPasswords(course.id, ids, { staffId: null })).rejects.toBeInstanceOf(CredentialsError);
      expect((await testDb.db.select().from(students).where(eq(students.passwordHash, 'x'))).length).toBe(0);
      expect(await testDb.db.select().from(auditLog)).toHaveLength(0);
    });

    it('accepts exactly 10', async () => {
      const course = await addCourse(testDb.db);
      const ids: string[] = [];
      for (let i = 0; i < 10; i += 1) ids.push((await enroll(course.id)).enrollmentId);
      expect(await issueStudentPasswords(course.id, ids, { staffId: null })).toHaveLength(10);
    });

    it('rejects an enrollment from another course without changing anyone', async () => {
      const course = await addCourse(testDb.db);
      const other = await addCourse(testDb.db, { section: '2' });
      const mine = await enroll(course.id);
      const foreign = await enroll(other.id, { passwordHash: 'foreign-hash' });
      await expect(issueStudentPasswords(course.id, [mine.enrollmentId, foreign.enrollmentId], { staffId: null })).rejects.toBeInstanceOf(CredentialsError);
      await expect(issueStudentPasswords(course.id, ['no-such-enrollment'], { staffId: null })).rejects.toBeInstanceOf(CredentialsError);
      const row = (await testDb.db.select().from(students).where(eq(students.id, foreign.student.id)))[0];
      expect(row?.passwordHash).toBe('foreign-hash');
      expect((await testDb.db.select().from(students).where(eq(students.id, mine.student.id)))[0]?.passwordHash).toBeNull();
    });

    it('does nothing for an empty list and ignores duplicates', async () => {
      const course = await addCourse(testDb.db);
      expect(await issueStudentPasswords(course.id, [], { staffId: null })).toEqual([]);
      const a = await enroll(course.id);
      expect(await issueStudentPasswords(course.id, [a.enrollmentId, a.enrollmentId], { staffId: null })).toHaveLength(1);
    });
  });

  describe('sendCredentialsEmails', () => {
    async function issue(emails: Array<string | null>) {
      const course = await addCourse(testDb.db);
      const ids: string[] = [];
      for (const [index, email] of emails.entries()) {
        ids.push((await enroll(course.id, { studentCode: `2430010${index}`, name: `Student ${index}`, email })).enrollmentId);
      }
      return { course, issued: await issueStudentPasswords(course.id, ids, { staffId: null }) };
    }

    it('fails every result without contacting SMTP when email is not set up', async () => {
      const { course, issued } = await issue(['one@example.test']);
      configure(false);
      const results = await sendCredentialsEmails(course.id, issued, { staffId: null });
      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({ ok: false, error: 'Email is not set up.' });
      expect(mail.sendMail).not.toHaveBeenCalled();
    });

    it('fails every result when APP_URL is missing', async () => {
      const { course, issued } = await issue(['one@example.test']);
      configure(false, { SMTP_HOST: 'smtp.example.test', SMTP_USER: 'portal@example.test', SMTP_PASS: 'fake-pass' });
      const results = await sendCredentialsEmails(course.id, issued, { staffId: null });
      expect(results[0]).toMatchObject({ ok: false });
      expect(results[0]?.error).toMatch(/APP_URL/);
      expect(mail.sendMail).not.toHaveBeenCalled();
    });

    it('sends the default wording with the new banner and footer when nothing is customized', async () => {
      const { course, issued } = await issue(['one@example.test']);
      await sendCredentialsEmails(course.id, issued, { staffId: null });
      const sent = mail.sendMail.mock.calls[0]?.[0];
      expect(sent?.subject).toBe('Your CSE220 section 1 portal login');
      expect(String(sent?.text)).toContain('Sent from Course Portal.');
      expect(String(sent?.html)).not.toMatch(/BRAC|University/);
    });

    it('uses the saved credentials template and keeps the login block and password', async () => {
      await testDb.db.insert(appSettings).values({
        key: 'email_templates',
        updatedAt: new Date(),
        value: { footer: 'Custom footer.', credentials: { subject: 'Login for {student_id}', body: 'Hello {first_name}\n\nOpen {link}' } },
      });
      const { course, issued } = await issue(['one@example.test', 'two@example.test']);
      const results = await sendCredentialsEmails(course.id, issued, { staffId: null });
      expect(results.map((r) => r.ok)).toEqual([true, true]);
      expect(mail.sendMail).toHaveBeenCalledTimes(2);
      const first = mail.sendMail.mock.calls[0]?.[0];
      expect(first?.subject).toBe('Login for 24300100');
      expect(String(first?.text)).toContain('Hello Student');
      expect(String(first?.text)).toContain('Open https://portal.example.test/');
      expect(String(first?.text)).toContain(`Password: ${issued[0]?.password ?? 'missing'}`);
      expect(String(first?.text)).toContain('Custom footer.');
      expect(String(first?.text)).not.toContain('Open the portal:');
      const logs = await testDb.db.select().from(emailLog);
      expect(logs.some((l) => l.subject.includes(issued[0]?.password ?? 'missing'))).toBe(false);
    });

    it('sends one email per student with an address and reports the others', async () => {
      const { course, issued } = await issue(['one@example.test', null, 'three@example.test']);
      const results = await sendCredentialsEmails(course.id, issued, { staffId: null });
      expect(results.map((r) => r.ok)).toEqual([true, false, true]);
      expect(results[1]).toMatchObject({ error: 'No email on file.', retryable: false, studentCode: '24300101' });
      expect(results.map((r) => r.enrollmentId)).toEqual(issued.map((i) => i.enrollmentId));
      expect(mail.sendMail).toHaveBeenCalledTimes(2);

      const first = mail.sendMail.mock.calls[0]?.[0];
      expect(first?.to).toBe('one@example.test');
      expect(String(first?.text)).toContain(issued[0]?.password ?? 'missing');
      expect(String(first?.text)).toContain('https://portal.example.test/');
      expect(String(first?.text)).toContain('24300100');

      const logs = await testDb.db.select().from(emailLog);
      expect(logs).toHaveLength(2);
      expect(logs.every((l) => l.kind === 'credentials' && l.courseId === course.id && l.status === 'sent')).toBe(true);
      expect(logs.some((l) => l.subject.includes(issued[0]?.password ?? 'missing'))).toBe(false);

      const audits = await testDb.db.select().from(auditLog).where(eq(auditLog.action, 'credentials.email'));
      expect(audits).toHaveLength(1);
      expect(audits[0]?.summary).not.toContain(issued[0]?.password ?? 'missing');
    });

    it('reports a failed send per recipient', async () => {
      const { course, issued } = await issue(['one@example.test', 'two@example.test']);
      mail.sendMail.mockRejectedValueOnce(Object.assign(new Error('x'), { responseCode: 550 })).mockResolvedValueOnce({});
      const results = await sendCredentialsEmails(course.id, issued, { staffId: null });
      expect(results.map((r) => r.ok)).toEqual([false, true]);
      expect(results[0]?.error).toBeTruthy();
    });

    it('does not send anything when nobody has an address', async () => {
      const { course, issued } = await issue([null]);
      const results = await sendCredentialsEmails(course.id, issued, { staffId: null });
      expect(results).toEqual([expect.objectContaining({ ok: false, error: 'No email on file.' })]);
      expect(mail.sendMail).not.toHaveBeenCalled();
    });
  });
});
