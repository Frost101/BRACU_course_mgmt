/**
 * Result type returned by every server action.
 * Client-safe: no server imports.
 */

export type ActionOk<T> = { ok: true; data: T };
export type ActionFail = { ok: false; error: string; fieldErrors?: Record<string, string> };
export type ActionResult<T = null> = ActionOk<T> | ActionFail;

export function ok(): ActionOk<null>;
export function ok<T>(data: T): ActionOk<T>;
export function ok<T>(data?: T): ActionOk<T | null> {
  return { ok: true, data: data === undefined ? null : data };
}

export function fail(error: string, fieldErrors?: Record<string, string>): ActionFail {
  return fieldErrors && Object.keys(fieldErrors).length > 0
    ? { ok: false, error, fieldErrors }
    : { ok: false, error };
}

export function isOk<T>(result: ActionResult<T>): result is ActionOk<T> {
  return result.ok;
}
