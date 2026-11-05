import { and, asc, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSession as createAuthSession } from '@/lib/auth/session';
import { addCourse, addStaff, pointAppAtDb, restoreApp, snapshotEnv, TestCookieJar } from '@/lib/auth/test-kit';
import { attendance, auditLog, authSessions, classSessions, enrollments, students } from '@/lib/db/schema';
import { newId } from '@/lib/ids';
import { createTestDb, type TestDb } from '@/test/db';
import { applyRoster } from '@/server/services/roster';
import { createSession, generateSchedule, importAttendance, updateSession } from './attendance';

const holder = vi.hoisted(() => ({ jar: null as unknown }));

vi.mock('next/headers', async () => {
  const kit = await import('@/lib/auth/test-kit');
  const testJar = new kit.TestCookieJar();
  holder.jar = testJar;
  return { cookies: async () => testJar, headers: async () => new Headers() };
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

function theJar(): TestCookieJar {
  if (!(holder.jar instanceof TestCookieJar)) throw new Error('cookie jar missing');
  return holder.jar;
}

describe('attendance actions', () => {
  let testDb: TestDb;
  const previous = snapshotEnv(['DATABASE_URL', 'TURSO_DATABASE_URL']);

  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => {
    await testDb.cleanup();
  });
  beforeEach(async () => {
    theJar().clear();
    await testDb.db.delete(authSessions);
    pointAppAtDb(testDb.url);
  });
  afterEach(() => restoreApp(previous));

  async function setup() {
    const owner = await addStaff(testDb.db, { role: 'owner' });
    await createAuthSession('staff', owner.id, { persistent: true });
    const course = await addCourse(testDb.db);
    const other = await addCourse(testDb.db, { code: 'CSE999' });
    const tag = newId().toUpperCase();
    const rows = [1, 2, 3].map((n) => ({
      studentCode: `A${tag}${n}`,
      name: `Fake Person ${n}`,
      email: `fake${n}.${tag.toLowerCase()}@example.edu`,
      serial: n,
    }));
    await applyRoster(course.id, rows, { staffId: owner.id }, { pastSessionsStatusKey: null, updateExisting: false });
    await applyRoster(other.id, [{ studentCode: `B${tag}1`, name: 'Elsewhere', email: null, serial: 1 }], { staffId: owner.id }, { pastSessionsStatusKey: null, updateExisting: false });
    const enrolled = async (courseId: string) =>
      testDb.db
        .select({ id: enrollments.id, code: students.studentCode })
        .from(enrollments)
        .innerJoin(students, eq(students.id, enrollments.studentId))
        .where(eq(enrollments.courseId, courseId))
        .orderBy(asc(students.studentCode));
    const mine = await enrolled(course.id);
    const foreign = (await enrolled(other.id))[0];
    if (!foreign) throw new Error('missing enrollment');
    return { owner, course, mine, foreign };
  }

  async function sessionsOf(courseId: string) {
    const rows = await testDb.db.select().from(classSessions).where(eq(classSessions.courseId, courseId));
    return rows.sort((a, b) => (a.date === b.date ? a.position - b.position : a.date < b.date ? -1 : 1)).map((r) => [r.date, r.label] as const);
  }

  it('numbers Lec classes by date when a class is added, edited or generated', async () => {
    const { course } = await setup();
    const first = await createSession({ courseId: course.id, date: '2026-10-04', label: 'Lec-1' });
    const second = await createSession({ courseId: course.id, date: '2026-10-11', label: 'Lec-2' });
    expect(first.ok && second.ok).toBe(true);

    // A past date goes first and the others move down.
    const past = await createSession({ courseId: course.id, date: '2026-10-01', label: 'Lec-3' });
    expect(past).toMatchObject({ ok: true, data: { label: 'Lec-1' } });
    expect(await sessionsOf(course.id)).toEqual([
      ['2026-10-01', 'Lec-1'],
      ['2026-10-04', 'Lec-2'],
      ['2026-10-11', 'Lec-3'],
    ]);

    // Other labels take no number and do not disturb the rest.
    await createSession({ courseId: course.id, date: '2026-10-02', label: 'Lab 1' });
    expect((await sessionsOf(course.id)).map(([, label]) => label)).toEqual(['Lec-1', 'Lab 1', 'Lec-2', 'Lec-3']);

    // Moving a class changes the order.
    if (!second.ok) throw new Error('missing session');
    expect((await updateSession({ courseId: course.id, sessionId: second.data.sessionId, date: '2026-09-20', label: 'Lec-3', topic: '' })).ok).toBe(true);
    expect(await sessionsOf(course.id)).toEqual([
      ['2026-09-20', 'Lec-1'],
      ['2026-10-01', 'Lec-2'],
      ['2026-10-02', 'Lab 1'],
      ['2026-10-04', 'Lec-3'],
    ]);

    // Generated classes are numbered among the existing ones, matching the preview.
    const generated = await generateSchedule({ courseId: course.id, startDate: '2026-09-27', weekdays: [0], count: 2 });
    expect(generated).toMatchObject({ ok: true, data: { created: 2 } });
    expect((await sessionsOf(course.id)).filter(([, label]) => label !== 'Lab 1').map(([, label]) => label)).toEqual([
      'Lec-1',
      'Lec-2',
      'Lec-3',
      'Lec-4',
      'Lec-5',
    ]);
  });

  it('imports into new and existing classes, keeping existing marks by default', async () => {
    const { owner, course, mine } = await setup();
    const [a, b, c] = mine;
    if (!a || !b || !c) throw new Error('missing enrollments');
    const existing = await createSession({ courseId: course.id, date: '2026-10-04', label: 'Lec-1' });
    if (!existing.ok) throw new Error('missing session');
    const existingId = existing.data.sessionId;
    await testDb.db.insert(attendance).values({ sessionId: existingId, enrollmentId: a.id, statusKey: 'A', updatedBy: owner.id });

    const columns = [
      {
        sessionId: existingId,
        date: '2026-10-04',
        label: 'Lec-1',
        cells: [
          { enrollmentId: a.id, statusKey: 'P' },
          { enrollmentId: b.id, statusKey: 'L' },
        ],
      },
      { sessionId: null, date: '2026-09-27', label: 'Lec-1', cells: [{ enrollmentId: c.id, statusKey: 'S' }] },
    ];
    const kept = await importAttendance({ courseId: course.id, overwrite: false, columns });
    expect(kept).toEqual({ ok: true, data: { created: 1, reused: 1, written: 2, kept: 1 } });

    // The new class is dated earlier, so it becomes Lec-1 and the old one Lec-2.
    expect(await sessionsOf(course.id)).toEqual([
      ['2026-09-27', 'Lec-1'],
      ['2026-10-04', 'Lec-2'],
    ]);
    const marks = async () =>
      (await testDb.db.select().from(attendance).where(eq(attendance.sessionId, existingId))).map((r) => `${r.enrollmentId}:${r.statusKey}`).sort();
    expect(await marks()).toEqual([`${a.id}:A`, `${b.id}:L`].sort());

    const replaced = await importAttendance({
      courseId: course.id,
      overwrite: true,
      columns: [{ sessionId: existingId, date: '2026-10-04', label: 'Lec-2', cells: columns[0]?.cells ?? [] }],
    });
    expect(replaced).toEqual({ ok: true, data: { created: 0, reused: 1, written: 1, kept: 1 } });
    expect(await marks()).toEqual([`${a.id}:P`, `${b.id}:L`].sort());

    const audits = await testDb.db.select().from(auditLog).where(and(eq(auditLog.courseId, course.id), eq(auditLog.action, 'attendance.import')));
    expect(audits).toHaveLength(2);
  });

  it('rejects ids from another course, unknown statuses and oversized input', async () => {
    const { course, mine, foreign } = await setup();
    const [a] = mine;
    if (!a) throw new Error('missing enrollment');
    const base = { courseId: course.id, overwrite: false };

    expect(
      await importAttendance({ ...base, columns: [{ sessionId: null, date: '2026-10-04', label: 'Lec-1', cells: [{ enrollmentId: foreign.id, statusKey: 'P' }] }] }),
    ).toEqual({ ok: false, error: 'Not found.' });
    expect(
      await importAttendance({ ...base, columns: [{ sessionId: newId(), date: '2026-10-04', label: 'Lec-1', cells: [{ enrollmentId: a.id, statusKey: 'P' }] }] }),
    ).toEqual({ ok: false, error: 'Not found.' });
    expect(
      await importAttendance({ ...base, columns: [{ sessionId: null, date: '2026-10-04', label: 'Lec-1', cells: [{ enrollmentId: a.id, statusKey: 'Z' }] }] }),
    ).toEqual({ ok: false, error: 'Unknown attendance status.' });

    const tooMany = Array.from({ length: 151 }, (_, i) => ({ sessionId: null, date: '2026-10-04', label: `Lec-${i}`, cells: [] }));
    expect((await importAttendance({ ...base, columns: tooMany })).ok).toBe(false);
    const badDate = await importAttendance({ ...base, columns: [{ sessionId: null, date: '2026-02-31', label: 'Lec-1', cells: [] }] });
    expect(badDate.ok).toBe(false);
    expect(await sessionsOf(course.id)).toEqual([]);
  });
});
