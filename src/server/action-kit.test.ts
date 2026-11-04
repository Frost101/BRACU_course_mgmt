import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createSession } from '@/lib/auth/session';
import {
  addCourse,
  addStaff,
  addStudent,
  assign,
  pointAppAtDb,
  restoreApp,
  snapshotEnv,
  TestCookieJar,
  TestNavigation,
} from '@/lib/auth/test-kit';
import { authSessions, staff } from '@/lib/db/schema';
import { fail, ok } from '@/lib/result';
import { createTestDb, type TestDb } from '@/test/db';
import { courseAction, fieldErrorsOf, ownerAction, publicAction, staffAction, studentAction } from './action-kit';

const holder = vi.hoisted(() => ({ jar: null as unknown, revalidate: null as unknown }));

vi.mock('next/headers', async () => {
  const kit = await import('@/lib/auth/test-kit');
  const testJar = new kit.TestCookieJar();
  holder.jar = testJar;
  return { cookies: async () => testJar, headers: async () => new Headers() };
});

vi.mock('next/cache', () => {
  const spy = vi.fn<(path: string, type?: string) => void>();
  holder.revalidate = spy;
  return { revalidatePath: spy };
});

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

function revalidateSpy(): ReturnType<typeof vi.fn<(path: string, type?: string) => void>> {
  if (typeof holder.revalidate !== 'function') throw new Error('revalidate spy missing');
  return holder.revalidate as ReturnType<typeof vi.fn<(path: string, type?: string) => void>>;
}

describe('action kit', () => {
  let testDb: TestDb;
  const previous = snapshotEnv(['DATABASE_URL', 'TURSO_DATABASE_URL']);
  const courseSchema = z.object({ courseId: z.string(), title: z.string().min(2, 'Title is too short.'), count: z.number().int().min(1, 'Use at least 1.') });

  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => {
    await testDb.cleanup();
  });
  beforeEach(async () => {
    theJar().clear();
    revalidateSpy().mockClear();
    await testDb.db.delete(authSessions);
    pointAppAtDb(testDb.url);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    restoreApp(previous);
  });

  async function signInStaff(overrides: Parameters<typeof addStaff>[1] = {}) {
    const member = await addStaff(testDb.db, overrides);
    await createSession('staff', member.id, { persistent: true });
    return member;
  }

  describe('fieldErrorsOf', () => {
    it('keeps the first message per field', () => {
      const parsed = z.object({ a: z.string().min(3, 'A first'), b: z.number() }).safeParse({ a: 'x', b: 'no' });
      if (parsed.success) throw new Error('expected failure');
      const errors = fieldErrorsOf(parsed.error);
      expect(errors.a).toBe('A first');
      expect(typeof errors.b).toBe('string');
    });
  });

  describe('input parsing', () => {
    it('returns field errors and does not run the handler', async () => {
      const owner = await signInStaff({ role: 'owner' });
      const course = await addCourse(testDb.db);
      const run = vi.fn(async () => ok(null));
      const action = courseAction('manage', courseSchema, run);
      const result = await action({ courseId: course.id, title: 'x', count: 0 });
      expect(result).toEqual({ ok: false, error: 'Check the highlighted fields.', fieldErrors: { title: 'Title is too short.', count: 'Use at least 1.' } });
      expect(run).not.toHaveBeenCalled();
      expect(revalidateSpy()).not.toHaveBeenCalled();
      expect(owner.id).toBeTruthy();
    });

    it('rejects input that is not an object', async () => {
      const action = publicAction(z.object({ name: z.string() }), async () => ok(null));
      expect(await action(null)).toMatchObject({ ok: false, error: 'Check the highlighted fields.' });
      expect(await action('text')).toMatchObject({ ok: false });
    });

    it('parses before checking access, so the first failure is about the fields', async () => {
      const action = ownerAction(z.object({ name: z.string() }), async () => ok(null));
      expect(await action({})).toMatchObject({ ok: false, error: 'Check the highlighted fields.' });
    });
  });

  describe('access failures', () => {
    it('says to sign in again when signed out', async () => {
      const course = await addCourse(testDb.db);
      const run = vi.fn(async () => ok(null));
      expect(await courseAction('view', courseSchema, run)({ courseId: course.id, title: 'ok', count: 1 })).toEqual({ ok: false, error: 'Please sign in again.' });
      expect(await ownerAction(z.object({}), run)({})).toEqual({ ok: false, error: 'Please sign in again.' });
      expect(await staffAction(z.object({}), run)({})).toEqual({ ok: false, error: 'Please sign in again.' });
      expect(await studentAction(z.object({}), run)({})).toEqual({ ok: false, error: 'Please sign in again.' });
      expect(run).not.toHaveBeenCalled();
    });

    it('says to change the password first while the flag is set', async () => {
      await signInStaff({ role: 'owner', mustChangePassword: true });
      const course = await addCourse(testDb.db);
      const run = vi.fn(async () => ok(null));
      expect(await courseAction('view', courseSchema, run)({ courseId: course.id, title: 'ok', count: 1 })).toEqual({ ok: false, error: 'Change your password first.' });
      expect(await staffAction(z.object({}), run)({})).toEqual({ ok: false, error: 'Change your password first.' });
      expect(run).not.toHaveBeenCalled();
    });

    it('says no access for a missing capability, another course or a missing course', async () => {
      const member = await signInStaff({ role: 'assistant' });
      const mine = await addCourse(testDb.db);
      const other = await addCourse(testDb.db, { section: '2' });
      await assign(testDb.db, mine.id, member.id, { marks: true });
      const run = vi.fn(async () => ok(null));
      const denied = { ok: false, error: 'You do not have access to this.' };
      expect(await courseAction('manage', courseSchema, run)({ courseId: mine.id, title: 'ok', count: 1 })).toEqual(denied);
      expect(await courseAction('attendance', courseSchema, run)({ courseId: mine.id, title: 'ok', count: 1 })).toEqual(denied);
      expect(await courseAction('marks', courseSchema, run)({ courseId: other.id, title: 'ok', count: 1 })).toEqual(denied);
      expect(await courseAction('marks', courseSchema, run)({ courseId: 'missing', title: 'ok', count: 1 })).toEqual(denied);
      expect(await ownerAction(z.object({}), run)({})).toEqual(denied);
      expect(run).not.toHaveBeenCalled();
      const allowed = await courseAction('marks', courseSchema, async () => ok('yes'))({ courseId: mine.id, title: 'ok', count: 1 });
      expect(allowed).toEqual({ ok: true, data: 'yes' });
    });

    it('says the course is archived for write capabilities, and lets view and allowArchived through', async () => {
      await signInStaff({ role: 'owner' });
      const course = await addCourse(testDb.db, { archived: true });
      const input = { courseId: course.id, title: 'ok', count: 1 };
      const run = vi.fn(async () => ok('done'));
      expect(await courseAction('manage', courseSchema, run)(input)).toEqual({ ok: false, error: 'This course is archived. Unarchive it to make changes.' });
      expect(run).not.toHaveBeenCalled();
      expect(await courseAction('view', courseSchema, run)(input)).toEqual({ ok: true, data: 'done' });
      expect(await courseAction('manage', courseSchema, run, { allowArchived: true })(input)).toEqual({ ok: true, data: 'done' });
    });

    it('refuses a student on staff actions and staff on student actions', async () => {
      const student = await addStudent(testDb.db);
      await createSession('student', student.id, { persistent: false });
      const run = vi.fn(async () => ok(null));
      expect(await staffAction(z.object({}), run)({})).toEqual({ ok: false, error: 'Please sign in again.' });
      expect(await studentAction(z.object({}), async ({ student: s }) => ok(s.id))({})).toEqual({ ok: true, data: student.id });
      theJar().clear();
      await signInStaff();
      expect(await studentAction(z.object({}), run)({})).toEqual({ ok: false, error: 'Please sign in again.' });
    });
  });

  describe('handler context', () => {
    it('gives course actions input, staff, course, settings and caps', async () => {
      const member = await signInStaff({ role: 'assistant' });
      const course = await addCourse(testDb.db);
      await assign(testDb.db, course.id, member.id, { attendance: true });
      const result = await courseAction('attendance', courseSchema, async (ctx) =>
        ok({
          title: ctx.input.title,
          staffId: ctx.staff.id,
          hasHash: 'passwordHash' in ctx.staff,
          courseId: ctx.course.id,
          presentKey: ctx.settings.attendance.presentKey,
          caps: ctx.caps,
        }),
      )({ courseId: course.id, title: 'Hello', count: 2, extra: 'dropped' });
      expect(result).toEqual({
        ok: true,
        data: { title: 'Hello', staffId: member.id, hasHash: false, courseId: course.id, presentKey: 'P', caps: ['view', 'attendance'] },
      });
    });

    it('gives owner and staff actions input and staff, and public actions only input', async () => {
      const owner = await signInStaff({ role: 'owner' });
      const schema = z.object({ n: z.number() });
      expect(await ownerAction(schema, async ({ input, staff: s }) => ok({ n: input.n, id: s.id }))({ n: 4 })).toEqual({ ok: true, data: { n: 4, id: owner.id } });
      expect(await staffAction(schema, async ({ input, staff: s }) => ok(input.n + s.name.length))({ n: 1 })).toMatchObject({ ok: true });
      expect(await publicAction(schema, async ({ input }) => ok(input.n * 2))({ n: 4 })).toEqual({ ok: true, data: 8 });
    });

    it('lets public actions run without a session', async () => {
      expect(await publicAction(z.object({}), async () => ok('open'))({})).toEqual({ ok: true, data: 'open' });
    });
  });

  describe('handler failures', () => {
    it('hides a thrown error behind a plain message and logs it', async () => {
      await signInStaff({ role: 'owner' });
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const result = await staffAction(z.object({}), async () => {
        throw new Error('SQLITE_ERROR: no such table secret_table');
      })({});
      expect(result).toEqual({ ok: false, error: 'Something went wrong. Try again.' });
      expect(JSON.stringify(result)).not.toContain('secret_table');
      expect(log).toHaveBeenCalled();
      expect(revalidateSpy()).not.toHaveBeenCalled();
    });

    it('rethrows redirect and notFound so Next can handle them', async () => {
      await signInStaff({ role: 'owner' });
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const redirecting = staffAction(z.object({}), async () => {
        throw new TestNavigation('redirect', '/dashboard');
      });
      await expect(redirecting({})).rejects.toBeInstanceOf(TestNavigation);
      const missing = staffAction(z.object({}), async () => {
        throw new TestNavigation('not-found', null);
      });
      await expect(missing({})).rejects.toBeInstanceOf(TestNavigation);
      expect(log).not.toHaveBeenCalled();
    });

    it('passes handler failures through untouched and does not revalidate them', async () => {
      await signInStaff({ role: 'owner' });
      const result = await staffAction(z.object({}), async () => fail('Nope.', { field: 'Bad.' }))({});
      expect(result).toEqual({ ok: false, error: 'Nope.', fieldErrors: { field: 'Bad.' } });
      expect(revalidateSpy()).not.toHaveBeenCalled();
    });
  });

  describe('revalidation', () => {
    it('revalidates the whole layout after a success by default', async () => {
      await signInStaff({ role: 'owner' });
      await staffAction(z.object({}), async () => ok(null))({});
      expect(revalidateSpy()).toHaveBeenCalledTimes(1);
      expect(revalidateSpy()).toHaveBeenCalledWith('/', 'layout');
    });

    it('skips it when revalidate is false', async () => {
      await signInStaff({ role: 'owner' });
      await staffAction(z.object({}), async () => ok(null), { revalidate: false })({});
      const course = await addCourse(testDb.db);
      await courseAction('view', courseSchema, async () => ok(null), { revalidate: false })({ courseId: course.id, title: 'ok', count: 1 });
      expect(revalidateSpy()).not.toHaveBeenCalled();
    });
  });

  it('checks the database on every call, so a deactivated member is refused at once', async () => {
    const member = await signInStaff({ role: 'owner' });
    const action = staffAction(z.object({}), async () => ok(null));
    expect(await action({})).toMatchObject({ ok: true });
    await testDb.db.update(staff).set({ active: false }).where(eq(staff.id, member.id));
    expect(await action({})).toEqual({ ok: false, error: 'Please sign in again.' });
  });
});
