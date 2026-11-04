import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashPassword } from '@/lib/auth/password';
import { createSession } from '@/lib/auth/session';
import { addCourse, addStaff, addStudent, assign, pointAppAtDb, restoreApp, snapshotEnv, TestCookieJar } from '@/lib/auth/test-kit';
import {
  attendance,
  auditLog,
  authSessions,
  classSessions,
  courses,
  courseStaff,
  enrollments,
  staff,
} from '@/lib/db/schema';
import { newId } from '@/lib/ids';
import { createTestDb, type TestDb } from '@/test/db';
import { changeEmail } from './account';
import {
  archiveCourse,
  deleteCourse,
  removeAttendanceStatus,
  saveAttendanceSettings,
  saveGradingSettings,
  unarchiveCourse,
  updateCourseInfo,
} from './course-settings';
import { createAssistant, resetStaffPassword, setAssistantCourses, setStaffActive } from './staff';
import { DEFAULT_COURSE_SETTINGS } from '@/lib/settings/course-settings';

const holder = vi.hoisted(() => ({ jar: null as unknown }));

vi.mock('next/headers', async () => {
  const kit = await import('@/lib/auth/test-kit');
  const jar = new kit.TestCookieJar();
  holder.jar = jar;
  return { cookies: async () => jar, headers: async () => ({ get: () => null }) };
});
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', async () => {
  const kit = await import('@/lib/auth/test-kit');
  return {
    redirect: (target: string): never => {
      throw new kit.TestNavigation('redirect', target);
    },
    notFound: (): never => {
      throw new kit.TestNavigation('not-found', null);
    },
    unstable_rethrow: (error: unknown): void => {
      if (error instanceof kit.TestNavigation) throw error;
    },
  };
});

const ENV_NAMES = ['DATABASE_URL', 'TURSO_DATABASE_URL', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'];
const INFO = { code: 'CSE220', title: 'Data Structures', section: '1', season: 'Fall', year: '2026', department: 'CSE', facultyName: 'Dr Test' };

describe('settings actions', () => {
  let testDb: TestDb;
  const previous = snapshotEnv(ENV_NAMES);

  function jar(): TestCookieJar {
    if (!(holder.jar instanceof TestCookieJar)) throw new Error('jar missing');
    return holder.jar;
  }

  async function signInAs(role: 'owner' | 'assistant', overrides: Parameters<typeof addStaff>[1] = {}) {
    const person = await addStaff(testDb.db, { role, ...overrides });
    await createSession('staff', person.id, { persistent: false });
    return person;
  }

  async function auditActions(courseId: string | null): Promise<string[]> {
    const rows = await testDb.db.select().from(auditLog);
    return rows.filter((row) => row.courseId === courseId).map((row) => row.action);
  }

  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => {
    await testDb.cleanup();
  });
  beforeEach(async () => {
    pointAppAtDb(testDb.url);
    jar().clear();
    await testDb.db.delete(authSessions);
    await testDb.db.delete(auditLog);
  });
  afterEach(() => {
    restoreApp(previous);
  });

  describe('course settings', () => {
    it('refuses an assistant', async () => {
      const course = await addCourse(testDb.db, { code: 'AST101' });
      const person = await signInAs('assistant');
      await assign(testDb.db, course.id, person.id, { attendance: true, marks: true });
      expect((await updateCourseInfo({ ...INFO, code: 'AST101', courseId: course.id, title: 'Changed' })).ok).toBe(false);
      expect((await archiveCourse({ courseId: course.id })).ok).toBe(false);
    });

    it('updates the info, normalizes it and audits it', async () => {
      const course = await addCourse(testDb.db, { code: 'INF101' });
      await signInAs('owner');
      const result = await updateCourseInfo({ ...INFO, courseId: course.id, code: ' inf 102 ', year: '2027' });
      expect(result.ok).toBe(true);
      const row = (await testDb.db.select().from(courses).where(eq(courses.id, course.id)))[0];
      expect(row).toMatchObject({ code: 'INF102', semester: 'Fall 2027' });
      expect(await auditActions(course.id)).toContain('course.info');
    });

    it('refuses a code, section and semester that another course has', async () => {
      await addCourse(testDb.db, { code: 'DUP200', section: '1', semester: 'Fall 2026' });
      const mine = await addCourse(testDb.db, { code: 'DUP201', section: '1', semester: 'Fall 2026' });
      await signInAs('owner');
      const result = await updateCourseInfo({ ...INFO, courseId: mine.id, code: 'dup200' });
      expect(result).toMatchObject({ ok: false, error: 'That course already exists.' });
    });

    it('reports a bad attendance value with the path of the field', async () => {
      const course = await addCourse(testDb.db, { code: 'ATT100' });
      await signInAs('owner');
      const value = structuredClone(DEFAULT_COURSE_SETTINGS.attendance);
      const first = value.statuses[0];
      if (first) first.code = 'TOOLONG';
      const result = await saveAttendanceSettings({ courseId: course.id, attendance: value });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.fieldErrors?.['statuses.0.code']).toBeDefined();
    });

    describe('with attendance records', () => {
      async function courseWithRecords(code: string) {
        const course = await addCourse(testDb.db, { code });
        const student = await addStudent(testDb.db);
        const enrollmentId = newId();
        const sessionId = newId();
        await testDb.db.insert(enrollments).values({ id: enrollmentId, courseId: course.id, studentId: student.id, createdAt: new Date() });
        await testDb.db.insert(classSessions).values({ id: sessionId, courseId: course.id, date: '2026-09-01', label: 'Lec-1', position: 0, createdAt: new Date() });
        await testDb.db.insert(attendance).values({ sessionId, enrollmentId, statusKey: 'L', updatedAt: new Date() });
        return { course, sessionId, enrollmentId };
      }

      it('refuses to drop a status that records use', async () => {
        const { course } = await courseWithRecords('ATT201');
        await signInAs('owner');
        const value = structuredClone(DEFAULT_COURSE_SETTINGS.attendance);
        value.statuses = value.statuses.filter((status) => status.key !== 'L');
        const result = await saveAttendanceSettings({ courseId: course.id, attendance: value });
        expect(result.ok).toBe(false);
        const stored = (await testDb.db.select().from(courses).where(eq(courses.id, course.id)))[0];
        expect(JSON.stringify(stored?.settings)).toContain('"key":"L"');
      });

      it('moves the records to the replacement and removes the status', async () => {
        const { course, sessionId, enrollmentId } = await courseWithRecords('ATT202');
        await signInAs('owner');
        const missing = await removeAttendanceStatus({ courseId: course.id, key: 'L', replacementKey: null });
        expect(missing.ok).toBe(false);
        const result = await removeAttendanceStatus({ courseId: course.id, key: 'L', replacementKey: 'P' });
        expect(result).toMatchObject({ ok: true, data: { recordsMoved: 1 } });
        const record = (await testDb.db.select().from(attendance).where(and(eq(attendance.sessionId, sessionId), eq(attendance.enrollmentId, enrollmentId))))[0];
        expect(record?.statusKey).toBe('P');
        const stored = (await testDb.db.select().from(courses).where(eq(courses.id, course.id)))[0];
        expect(JSON.stringify(stored?.settings)).not.toContain('"key":"L"');
      });

      it('does not remap records of another course', async () => {
        const { course } = await courseWithRecords('ATT203');
        const other = await courseWithRecords('ATT204');
        await signInAs('owner');
        await removeAttendanceStatus({ courseId: course.id, key: 'L', replacementKey: 'P' });
        const rows = await testDb.db.select().from(attendance).where(eq(attendance.sessionId, other.sessionId));
        expect(rows[0]?.statusKey).toBe('L');
      });
    });

    it('saves grading sorted by minimum', async () => {
      const course = await addCourse(testDb.db, { code: 'GRD100' });
      await signInAs('owner');
      const result = await saveGradingSettings({
        courseId: course.id,
        grading: {
          scale: [
            { letter: 'F', min: 0, points: 0 },
            { letter: 'A', min: 80, points: 4 },
            { letter: 'B', min: 60, points: 3 },
          ],
          roundTotal: true,
          noBumpThresholds: [],
          capTotal: false,
        },
      });
      expect(result.ok).toBe(true);
      const stored = (await testDb.db.select().from(courses).where(eq(courses.id, course.id)))[0];
      const grading = stored?.settings.grading as { scale: Array<{ letter: string }> } | undefined;
      expect(grading?.scale.map((row) => row.letter)).toEqual(['A', 'B', 'F']);
    });

    it('archives and unarchives', async () => {
      const course = await addCourse(testDb.db, { code: 'ARC100' });
      await signInAs('owner');
      expect((await archiveCourse({ courseId: course.id })).ok).toBe(true);
      expect((await archiveCourse({ courseId: course.id })).ok).toBe(false);
      expect((await updateCourseInfo({ ...INFO, courseId: course.id, code: 'ARC100' })).ok).toBe(false);
      expect((await unarchiveCourse({ courseId: course.id })).ok).toBe(true);
      expect((await testDb.db.select().from(courses).where(eq(courses.id, course.id)))[0]?.archived).toBe(false);
    });

    it('deletes only with the typed code and leaves an audit row without a course id', async () => {
      const course = await addCourse(testDb.db, { code: 'DEL100', archived: true });
      await signInAs('owner');
      const wrong = await deleteCourse({ courseId: course.id, confirmCode: 'del100' });
      expect(wrong.ok).toBe(false);
      expect(await testDb.db.select().from(courses).where(eq(courses.id, course.id))).toHaveLength(1);
      const result = await deleteCourse({ courseId: course.id, confirmCode: 'DEL100' });
      expect(result).toMatchObject({ ok: true, data: { redirectTo: '/dashboard' } });
      expect(await testDb.db.select().from(courses).where(eq(courses.id, course.id))).toHaveLength(0);
      const logged = (await testDb.db.select().from(auditLog)).find((row) => row.action === 'course.delete');
      expect(logged?.courseId).toBeNull();
      expect(logged?.summary).toContain('DEL100');
    });
  });

  describe('staff', () => {
    it('refuses everything for an assistant', async () => {
      const target = await addStaff(testDb.db, { role: 'assistant' });
      await signInAs('assistant');
      expect((await createAssistant({ name: 'X', email: 'x@example.test', sendEmail: false })).ok).toBe(false);
      expect((await setStaffActive({ staffId: target.id, active: false })).ok).toBe(false);
      expect((await resetStaffPassword({ staffId: target.id })).ok).toBe(false);
    });

    it('creates an assistant with a generated password that must be changed', async () => {
      await signInAs('owner');
      const result = await createAssistant({ name: 'Rina Das', email: ' Rina.Das@Example.TEST ', sendEmail: true });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.password).toHaveLength(16);
      expect(result.data.emailed).toBe('skipped');
      const row = (await testDb.db.select().from(staff).where(eq(staff.id, result.data.staffId)))[0];
      expect(row).toMatchObject({ email: 'rina.das@example.test', role: 'assistant', active: true, mustChangePassword: true });
      expect(row?.passwordHash).not.toContain(result.data.password);
      const logged = (await testDb.db.select().from(auditLog)).filter((entry) => entry.action === 'staff.create');
      expect(logged).toHaveLength(1);
      expect(JSON.stringify(logged)).not.toContain(result.data.password);
      const again = await createAssistant({ name: 'Rina', email: 'RINA.DAS@example.test', sendEmail: false });
      expect(again).toMatchObject({ ok: false, fieldErrors: { email: 'That email already has an account.' } });
    });

    it('replaces the course assignments and checks the course ids', async () => {
      const a = await addCourse(testDb.db, { code: 'STF101' });
      const b = await addCourse(testDb.db, { code: 'STF102' });
      const person = await addStaff(testDb.db, { role: 'assistant' });
      await signInAs('owner');
      const first = await setAssistantCourses({
        staffId: person.id,
        assignments: [
          { courseId: a.id, attendance: true, marks: false },
          { courseId: b.id, attendance: false, marks: true },
        ],
      });
      expect(first.ok).toBe(true);
      const second = await setAssistantCourses({ staffId: person.id, assignments: [{ courseId: b.id, attendance: true, marks: true }] });
      expect(second.ok).toBe(true);
      const links = await testDb.db.select().from(courseStaff).where(eq(courseStaff.staffId, person.id));
      expect(links).toHaveLength(1);
      expect(links[0]).toMatchObject({ courseId: b.id, canAttendance: true, canMarks: true });
      const bad = await setAssistantCourses({ staffId: person.id, assignments: [{ courseId: 'missing', attendance: true, marks: true }] });
      expect(bad.ok).toBe(false);
      expect(await testDb.db.select().from(courseStaff).where(eq(courseStaff.staffId, person.id))).toHaveLength(1);
    });

    it('resets a password, ends sessions and shows the new one', async () => {
      const person = await addStaff(testDb.db, { role: 'assistant', passwordHash: await hashPassword('old-password-value-1') });
      await testDb.db.insert(authSessions).values({ id: 'other-session', userType: 'staff', userId: person.id, expiresAt: new Date(Date.now() + 1e7), createdAt: new Date(), lastSeenAt: new Date() });
      await signInAs('owner');
      const result = await resetStaffPassword({ staffId: person.id });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const row = (await testDb.db.select().from(staff).where(eq(staff.id, person.id)))[0];
      expect(row?.mustChangePassword).toBe(true);
      expect(row?.passwordHash).not.toBe(person.passwordHash);
      expect(await testDb.db.select().from(authSessions).where(eq(authSessions.userId, person.id))).toHaveLength(0);
    });

    it('never resets, deactivates or edits the owner', async () => {
      const owner = await signInAs('owner');
      expect((await resetStaffPassword({ staffId: owner.id })).ok).toBe(false);
      expect((await setStaffActive({ staffId: owner.id, active: false })).ok).toBe(false);
      expect((await setAssistantCourses({ staffId: owner.id, assignments: [] })).ok).toBe(false);
      expect((await testDb.db.select().from(staff).where(eq(staff.id, owner.id)))[0]?.active).toBe(true);
    });

    it('deactivates and ends sessions, then activates again', async () => {
      const person = await addStaff(testDb.db, { role: 'assistant' });
      await testDb.db.insert(authSessions).values({ id: 'assistant-session', userType: 'staff', userId: person.id, expiresAt: new Date(Date.now() + 1e7), createdAt: new Date(), lastSeenAt: new Date() });
      await signInAs('owner');
      expect((await setStaffActive({ staffId: person.id, active: false })).ok).toBe(true);
      expect((await testDb.db.select().from(staff).where(eq(staff.id, person.id)))[0]?.active).toBe(false);
      expect(await testDb.db.select().from(authSessions).where(eq(authSessions.userId, person.id))).toHaveLength(0);
      expect((await setStaffActive({ staffId: person.id, active: true })).ok).toBe(true);
      expect((await testDb.db.select().from(staff).where(eq(staff.id, person.id)))[0]?.active).toBe(true);
    });
  });

  describe('changeEmail', () => {
    async function signInWithPassword(password: string) {
      const person = await addStaff(testDb.db, { role: 'assistant', passwordHash: await hashPassword(password) });
      await createSession('staff', person.id, { persistent: false });
      return person;
    }

    it('refuses a wrong password', async () => {
      const person = await signInWithPassword('correct-horse-battery-1');
      const result = await changeEmail({ currentPassword: 'wrong-password-value-1', newEmail: 'fresh@example.test' });
      expect(result).toMatchObject({ ok: false, fieldErrors: { currentPassword: 'Current password is incorrect.' } });
      expect((await testDb.db.select().from(staff).where(eq(staff.id, person.id)))[0]?.email).toBe(person.email);
    });

    it('refuses an email another staff member uses', async () => {
      const other = await addStaff(testDb.db, { role: 'assistant' });
      await signInWithPassword('correct-horse-battery-2');
      const result = await changeEmail({ currentPassword: 'correct-horse-battery-2', newEmail: other.email.toUpperCase() });
      expect(result).toMatchObject({ ok: false, fieldErrors: { newEmail: 'That email already has an account.' } });
    });

    it('changes the email and keeps only the current session', async () => {
      const person = await signInWithPassword('correct-horse-battery-3');
      await testDb.db.insert(authSessions).values({ id: 'elsewhere', userType: 'staff', userId: person.id, expiresAt: new Date(Date.now() + 1e7), createdAt: new Date(), lastSeenAt: new Date() });
      const result = await changeEmail({ currentPassword: 'correct-horse-battery-3', newEmail: ' New.Address@Example.test ' });
      expect(result.ok).toBe(true);
      expect((await testDb.db.select().from(staff).where(eq(staff.id, person.id)))[0]?.email).toBe('new.address@example.test');
      const sessions = await testDb.db.select().from(authSessions).where(eq(authSessions.userId, person.id));
      expect(sessions).toHaveLength(1);
      expect(sessions[0]?.id).not.toBe('elsewhere');
      const logged = (await testDb.db.select().from(auditLog)).filter((entry) => entry.action === 'account.email');
      expect(logged).toHaveLength(1);
      expect(logged[0]?.summary).not.toContain('correct-horse');
    });
  });
});
