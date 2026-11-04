import 'server-only';
import { revalidatePath } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import {
  resolveCourseAccess,
  resolveStaff,
  resolveStudent,
  type DenyReason,
} from '@/lib/auth/guards';
import type { Capability, SafeStaff, SafeStudent } from '@/lib/auth/types';
import type { CourseRow } from '@/lib/db/schema';
import { fail, type ActionResult } from '@/lib/result';
import type { CourseSettings } from '@/lib/settings/course-settings';

export type ActionOptions = { revalidate?: boolean; allowArchived?: boolean };
export type Action<T> = (input: unknown) => Promise<ActionResult<T>>;

export type CourseContext<S extends z.ZodType> = {
  input: z.output<S>;
  staff: SafeStaff;
  course: CourseRow;
  settings: CourseSettings;
  caps: Capability[];
};
export type StaffContext<S extends z.ZodType> = { input: z.output<S>; staff: SafeStaff };
export type StudentContext<S extends z.ZodType> = { input: z.output<S>; student: SafeStudent };
export type PublicContext<S extends z.ZodType> = { input: z.output<S> };

const DENIED: Record<DenyReason, string> = {
  'signed-out': 'Please sign in again.',
  'must-change-password': 'Change your password first.',
  'no-access': 'You do not have access to this.',
  archived: 'This course is archived. Unarchive it to make changes.',
};

const FAILED = 'Something went wrong. Try again.';

/** First message per field, from z.flattenError. */
export function fieldErrorsOf(error: z.ZodError): Record<string, string> {
  const flat = z.flattenError(error);
  const out: Record<string, string> = {};
  for (const [field, messages] of Object.entries(flat.fieldErrors)) {
    const first = Array.isArray(messages) ? messages[0] : undefined;
    if (typeof first === 'string') out[field] = first;
  }
  return out;
}

type Guarded<A> = { ok: true; value: A } | { ok: false; reason: DenyReason };

/**
 * The shared pipeline: parse, resolve access, run the handler inside try/catch, revalidate.
 * Next control-flow errors (redirect, notFound) are rethrown. Anything else is logged and hidden.
 */
function build<S extends z.ZodType, A, T>(
  schema: S,
  guard: (input: z.output<S>) => Promise<Guarded<A>>,
  run: (input: z.output<S>, access: A) => Promise<ActionResult<T>>,
  options: ActionOptions | undefined,
): Action<T> {
  return async (raw: unknown) => {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) return fail('Check the highlighted fields.', fieldErrorsOf(parsed.error));
    try {
      const guarded = await guard(parsed.data);
      if (!guarded.ok) return fail(DENIED[guarded.reason]);
      const result = await run(parsed.data, guarded.value);
      if (result.ok && options?.revalidate !== false) revalidatePath('/', 'layout');
      return result;
    } catch (error) {
      unstable_rethrow(error);
      console.error('Action failed', error);
      return fail(FAILED);
    }
  };
}

/** Course-scoped action. The schema must contain `courseId`. */
export function courseAction<S extends z.ZodType<{ courseId: string }>, T>(
  cap: Capability,
  schema: S,
  run: (ctx: CourseContext<S>) => Promise<ActionResult<T>>,
  opts?: ActionOptions,
): Action<T> {
  return build(
    schema,
    async (input): Promise<Guarded<{ staff: SafeStaff; course: CourseRow; settings: CourseSettings; caps: Capability[] }>> => {
      const result = await resolveCourseAccess(input.courseId, cap, { allowArchived: opts?.allowArchived === true });
      if (!result.ok) return result;
      const { staff, course, settings, caps } = result.access;
      return { ok: true, value: { staff, course, settings, caps } };
    },
    (input, access) => run({ input, ...access }),
    opts,
  );
}

/** Owner only: new course, staff management, backups. */
export function ownerAction<S extends z.ZodType, T>(
  schema: S,
  run: (ctx: StaffContext<S>) => Promise<ActionResult<T>>,
  opts?: ActionOptions,
): Action<T> {
  return build(
    schema,
    async () => {
      const result = await resolveStaff({ owner: true });
      return result.ok ? { ok: true, value: result.value } : result;
    },
    (input, staff) => run({ input, staff }),
    opts,
  );
}

/** Any signed-in, active staff member. */
export function staffAction<S extends z.ZodType, T>(
  schema: S,
  run: (ctx: StaffContext<S>) => Promise<ActionResult<T>>,
  opts?: ActionOptions,
): Action<T> {
  return build(
    schema,
    async () => {
      const result = await resolveStaff();
      return result.ok ? { ok: true, value: result.value } : result;
    },
    (input, staff) => run({ input, staff }),
    opts,
  );
}

/** A signed-in student. */
export function studentAction<S extends z.ZodType, T>(
  schema: S,
  run: (ctx: StudentContext<S>) => Promise<ActionResult<T>>,
  opts?: ActionOptions,
): Action<T> {
  return build(
    schema,
    async () => {
      const result = await resolveStudent();
      return result.ok ? { ok: true, value: result.value } : result;
    },
    (input, student) => run({ input, student }),
    opts,
  );
}

/** No sign-in needed. Still validated, wrapped and never throws to the client. */
export function publicAction<S extends z.ZodType, T>(
  schema: S,
  run: (ctx: PublicContext<S>) => Promise<ActionResult<T>>,
  opts?: ActionOptions,
): Action<T> {
  return build(
    schema,
    async () => ({ ok: true, value: null }),
    (input) => run({ input }),
    opts,
  );
}
