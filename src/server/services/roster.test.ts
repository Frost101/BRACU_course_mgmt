import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb, resetDbCache } from '@/lib/db';
import { attendance, auditLog, classSessions, courses, enrollments, students } from '@/lib/db/schema';
import { resetEnvCache } from '@/lib/env';
import { newId } from '@/lib/ids';
import { DEFAULT_COURSE_SETTINGS } from '@/lib/settings/course-settings';
import { createTestDb, type TestDb } from '@/test/db';
import { applyRoster, previewRoster, type RosterInputRow } from './roster';

const row = (studentCode: string, name: string, email: string | null = null, serial: number | null = null): RosterInputRow => ({
  studentCode,
  name,
  email,
  serial,
});

describe('roster service', () => {
  let testDb: TestDb;
  const previous = { database: process.env.DATABASE_URL, turso: process.env.TURSO_DATABASE_URL };
  const actor = { staffId: null };

  beforeAll(async () => {
    testDb = await createTestDb();
  });
  beforeEach(() => {
    process.env.DATABASE_URL = testDb.url;
    delete process.env.TURSO_DATABASE_URL;
    resetEnvCache();
    resetDbCache();
  });
  afterEach(() => {
    resetDbCache();
    if (previous.database === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous.database;
    if (previous.turso !== undefined) process.env.TURSO_DATABASE_URL = previous.turso;
    resetEnvCache();
  });
  afterAll(async () => {
    await testDb.cleanup();
  });

  let counter = 0;
  async function makeCourse(): Promise<string> {
    counter += 1;
    const id = newId();
    await getDb()
      .insert(courses)
      .values({ id, code: `RST${counter}`, title: 'Roster test', section: '1', semester: 'Fall 2026', department: 'CSE', facultyName: 'Dr Test', settings: DEFAULT_COURSE_SETTINGS });
    return id;
  }

  async function makeStudent(code: string, name: string, email: string | null = null): Promise<string> {
    const id = newId();
    await getDb().insert(students).values({ id, studentCode: code, name, email });
    return id;
  }

  async function enroll(courseId: string, studentId: string, serial: number | null = null): Promise<string> {
    const id = newId();
    await getDb().insert(enrollments).values({ id, courseId, studentId, serial });
    return id;
  }

  async function rosterOf(courseId: string) {
    return getDb()
      .select({ code: students.studentCode, name: students.name, email: students.email, serial: enrollments.serial, id: enrollments.id, hash: students.passwordHash })
      .from(enrollments)
      .innerJoin(students, eq(students.id, enrollments.studentId))
      .where(eq(enrollments.courseId, courseId));
  }

  describe('previewRoster', () => {
    it('classifies new, enroll, update and unchanged rows', async () => {
      const courseId = await makeCourse();
      const otherCourse = await makeCourse();
      const enrolledId = await makeStudent('21300001', 'Rafi Ahmed', 'rafi@example.edu');
      await enroll(courseId, enrolledId);
      const sameId = await makeStudent('21300002', 'Nusrat Jahan', 'nusrat@example.edu');
      await enroll(courseId, sameId);
      const elsewhere = await makeStudent('21300003', 'Tahmid Hasan');
      await enroll(otherCourse, elsewhere);

      const preview = await previewRoster(courseId, [
        row('21300010', 'Maliha Khan', 'MALIHA@example.edu', 5),
        row('21300003', 'Tahmid Hasan'),
        row('21300001', 'Rafi Ahmed Khan', 'rafi@example.edu'),
        row('21300002', 'Nusrat Jahan', 'NUSRAT@example.edu'),
      ]);
      expect(preview.rows.map((r) => r.status)).toEqual(['new', 'enroll', 'update', 'unchanged']);
      expect(preview.counts).toEqual({ new: 1, enroll: 1, update: 1, unchanged: 1, error: 0 });
      expect(preview.rows[0]).toMatchObject({ studentCode: '21300010', email: 'maliha@example.edu', serial: 5, index: 0 });
      expect(preview.rows[2]?.changes).toEqual({ name: ['Rafi Ahmed', 'Rafi Ahmed Khan'] });
      expect(preview.rows[3]?.changes).toBeUndefined();
    });

    it('reports email changes for an existing student', async () => {
      const courseId = await makeCourse();
      await enroll(courseId, await makeStudent('21300021', 'Sadia Islam', null));
      const preview = await previewRoster(courseId, [row('21300021', 'Sadia Islam', 'sadia@example.edu')]);
      expect(preview.rows[0]?.status).toBe('update');
      expect(preview.rows[0]?.changes).toEqual({ email: [null, 'sadia@example.edu'] });
    });

    it('flags every error case', async () => {
      const courseId = await makeCourse();
      const preview = await previewRoster(courseId, [
        row('', 'No Id'),
        row('bad id!', 'Bad Id'),
        row('21300031', 'Bad Email', 'not-an-email'),
        row('21300032', '   '),
        row('21300033', 'First One', 'dup@example.edu'),
        row('21300033', 'Same Id Again'),
        row('21300034', 'Same Email', 'DUP@example.edu'),
        row('21300035', 'Fine Student'),
      ]);
      expect(preview.rows.map((r) => r.status)).toEqual(['error', 'error', 'error', 'error', 'new', 'error', 'error', 'new']);
      expect(preview.rows[0]?.message).toMatch(/missing/i);
      expect(preview.rows[1]?.message).toMatch(/not valid/i);
      expect(preview.rows[2]?.message).toMatch(/email/i);
      expect(preview.rows[3]?.message).toMatch(/name/i);
      expect(preview.rows[5]?.message).toMatch(/duplicate student id/i);
      expect(preview.rows[6]?.message).toMatch(/duplicate email/i);
      expect(preview.counts).toEqual({ new: 2, enroll: 0, update: 0, unchanged: 0, error: 6 });
    });

    it('does not need a name for an existing student', async () => {
      const courseId = await makeCourse();
      await makeStudent('21300041', 'Known Student');
      const preview = await previewRoster(courseId, [row('21300041', '')]);
      expect(preview.rows[0]?.status).toBe('enroll');
    });

    it('turns an email owned by another student into a warning and does not apply it', async () => {
      const courseId = await makeCourse();
      await makeStudent('21301293', 'Owner Student', 'shared@example.edu');
      const preview = await previewRoster(courseId, [row('21300051', 'New Student', 'shared@example.edu')]);
      expect(preview.rows[0]?.status).toBe('new');
      expect(preview.rows[0]?.warnings).toEqual(['Email already used by student 21301293']);
    });

    it('normalizes spreadsheet style IDs', async () => {
      const courseId = await makeCourse();
      const preview = await previewRoster(courseId, [row('2.1301E7', 'Sci Id'), row('21300061.0', 'Decimal Id')]);
      expect(preview.rows.map((r) => r.studentCode)).toEqual(['21301000', '21300061']);
    });

    it('handles more rows than one IN list holds', async () => {
      const courseId = await makeCourse();
      const rows = Array.from({ length: 1100 }, (_, i) => row(`9${String(i).padStart(7, '0')}`, `Bulk ${i}`, `bulk${i}@example.edu`));
      const preview = await previewRoster(courseId, rows);
      expect(preview.counts.new).toBe(1100);
    });
  });

  describe('applyRoster', () => {
    it('adds new students without a password and enrolls them with continuing serials', async () => {
      const courseId = await makeCourse();
      await enroll(courseId, await makeStudent('21300101', 'Existing One'), 7);
      const result = await applyRoster(
        courseId,
        [row('21300102', 'Added Two', 'Two@Example.edu'), row('21300103', 'Added Three', null, 20), row('21300104', 'Added Four')],
        actor,
        { pastSessionsStatusKey: null, updateExisting: false },
      );
      expect(result).toEqual({ added: 3, enrolled: 0, updated: 0, skipped: 0 });
      const roster = await rosterOf(courseId);
      const byCode = new Map(roster.map((r) => [r.code, r]));
      expect(byCode.get('21300102')).toMatchObject({ email: 'two@example.edu', serial: 21, hash: null });
      expect(byCode.get('21300103')?.serial).toBe(20);
      expect(byCode.get('21300104')?.serial).toBe(22);
      const audits = await getDb().select().from(auditLog).where(eq(auditLog.courseId, courseId));
      expect(audits.map((a) => a.action)).toEqual(['roster.import']);
    });

    it('enrolls existing students and only updates them when asked', async () => {
      const courseId = await makeCourse();
      const otherCourse = await makeCourse();
      const known = await makeStudent('21300111', 'Old Name', 'old@example.edu');
      await enroll(otherCourse, known);
      const enrolled = await makeStudent('21300112', 'Enrolled Old');
      await enroll(courseId, enrolled);
      const input = [row('21300111', 'New Name', 'new@example.edu'), row('21300112', 'Enrolled New')];

      const first = await applyRoster(courseId, input, actor, { pastSessionsStatusKey: null, updateExisting: false });
      expect(first).toEqual({ added: 0, enrolled: 1, updated: 0, skipped: 1 });
      let [student] = await getDb().select().from(students).where(eq(students.id, known));
      expect(student).toMatchObject({ name: 'Old Name', email: 'old@example.edu' });
      expect((await rosterOf(courseId)).length).toBe(2);

      await getDb().delete(enrollments).where(eq(enrollments.studentId, known));
      await enroll(otherCourse, known);
      const second = await applyRoster(courseId, input, actor, { pastSessionsStatusKey: null, updateExisting: true });
      expect(second).toEqual({ added: 0, enrolled: 1, updated: 2, skipped: 0 });
      [student] = await getDb().select().from(students).where(eq(students.id, known));
      expect(student).toMatchObject({ name: 'New Name', email: 'new@example.edu' });
      const [other] = await getDb().select().from(students).where(eq(students.id, enrolled));
      expect(other?.name).toBe('Enrolled New');
    });

    it('never applies an email that belongs to another student, even when updating', async () => {
      const courseId = await makeCourse();
      await makeStudent('21301295', 'Owner', 'taken@example.edu');
      await makeStudent('21301296', 'Owner Two', 'taken2@example.edu');
      const mine = await makeStudent('21300121', 'Mine', 'mine@example.edu');
      await enroll(courseId, mine);
      const result = await applyRoster(
        courseId,
        [row('21300121', 'Mine Renamed', 'taken@example.edu'), row('21300122', 'Brand New', 'taken2@example.edu')],
        actor,
        { pastSessionsStatusKey: null, updateExisting: true },
      );
      expect(result).toMatchObject({ added: 1, updated: 1 });
      const roster = await rosterOf(courseId);
      expect(roster.find((r) => r.code === '21300121')).toMatchObject({ name: 'Mine Renamed', email: 'mine@example.edu' });
      expect(roster.find((r) => r.code === '21300122')?.email).toBeNull();
    });

    it('skips error rows and ignores what the client claims', async () => {
      const courseId = await makeCourse();
      const result = await applyRoster(courseId, [row('', 'No Id'), row('21300131', 'Good'), row('21300131', 'Dup')], actor, {
        pastSessionsStatusKey: null,
        updateExisting: false,
      });
      expect(result).toEqual({ added: 1, enrolled: 0, updated: 0, skipped: 2 });
      expect((await rosterOf(courseId)).map((r) => r.name)).toEqual(['Good']);
    });

    it('writes nothing when there is nothing to do', async () => {
      const courseId = await makeCourse();
      const result = await applyRoster(courseId, [row('', 'x')], actor, { pastSessionsStatusKey: null, updateExisting: true });
      expect(result).toEqual({ added: 0, enrolled: 0, updated: 0, skipped: 1 });
      expect(await getDb().select().from(auditLog).where(eq(auditLog.courseId, courseId))).toEqual([]);
    });

    it('throws for a missing course', async () => {
      await expect(applyRoster('missing', [], actor, { pastSessionsStatusKey: null, updateExisting: false })).rejects.toThrow('Course not found');
    });

    it('records the chosen status for every held session of each new enrollment', async () => {
      const courseId = await makeCourse();
      const db = getDb();
      const present = await enroll(courseId, await makeStudent('21300141', 'Present Student'));
      const sessionIds = [newId(), newId(), newId()];
      await db.insert(classSessions).values(
        sessionIds.map((id, i) => ({ id, courseId, date: `2026-09-0${i + 1}`, label: `Lec-${i + 1}`, position: i })),
      );
      // Sessions 1 and 2 are held; session 3 has no records.
      await db.insert(attendance).values([
        { sessionId: sessionIds[0] ?? '', enrollmentId: present, statusKey: 'P' },
        { sessionId: sessionIds[1] ?? '', enrollmentId: present, statusKey: 'P' },
      ]);
      await applyRoster(courseId, [row('21300142', 'Late Joiner'), row('21300141', 'Present Student')], { staffId: null }, {
        pastSessionsStatusKey: 'S',
        updateExisting: false,
      });
      const joiner = (await rosterOf(courseId)).find((r) => r.code === '21300142');
      const records = await db.select().from(attendance).where(eq(attendance.enrollmentId, joiner?.id ?? ''));
      expect(records.map((r) => r.sessionId).sort()).toEqual([sessionIds[0] ?? '', sessionIds[1] ?? ''].sort());
      expect(records.map((r) => r.statusKey)).toEqual(['S', 'S']);
    });

    it('ignores an unknown past session status key and a null key', async () => {
      const courseId = await makeCourse();
      const db = getDb();
      const first = await enroll(courseId, await makeStudent('21300151', 'First'));
      const sessionId = newId();
      await db.insert(classSessions).values({ id: sessionId, courseId, date: '2026-09-06', label: 'Lec-1', position: 0 });
      await db.insert(attendance).values({ sessionId, enrollmentId: first, statusKey: 'P' });
      await applyRoster(courseId, [row('21300152', 'Unknown Key')], actor, { pastSessionsStatusKey: 'ZZ', updateExisting: false });
      await applyRoster(courseId, [row('21300153', 'Null Key')], actor, { pastSessionsStatusKey: null, updateExisting: false });
      expect((await db.select().from(attendance).where(eq(attendance.sessionId, sessionId))).length).toBe(1);
    });
  });
});
