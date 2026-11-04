'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ActionResult } from '@/lib/result';
import { useToast } from './toast';

export type UseActionOptions<T> = {
  /** Toast shown on success. A function can build the text from the returned data. */
  successMessage?: string | ((data: T) => string);
  onSuccess?: (data: T) => void;
  onError?: (error: string, fieldErrors: Record<string, string>) => void;
};

export type UseActionResult<I, T> = {
  run: (input: I) => Promise<ActionResult<T>>;
  pending: boolean;
  fieldErrors: Record<string, string>;
  error: string | null;
};

const NO_FIELD_ERRORS: Record<string, string> = {};
const GENERIC_ERROR = 'Something went wrong. Try again.';

function redirectTarget(data: unknown): string | null {
  if (typeof data !== 'object' || data === null || !('redirectTo' in data)) return null;
  const target = data.redirectTo;
  // Only same-site paths: a protocol-relative "//host" would leave the app.
  return typeof target === 'string' && target.startsWith('/') && !target.startsWith('//') ? target : null;
}

/**
 * Runs a server action and handles the common outcomes: error toast, optional success toast,
 * redirect when the data carries redirectTo, and field errors for inline display.
 */
export function useAction<I, T>(
  action: (input: I) => Promise<ActionResult<T>>,
  options?: UseActionOptions<T>,
): UseActionResult<I, T> {
  const router = useRouter();
  const toast = useToast();
  const [inFlight, setInFlight] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>(NO_FIELD_ERRORS);
  const [error, setError] = useState<string | null>(null);

  // Latest values behind refs keep `run` stable for effect dependencies.
  const latest = useRef({ action, options, router, toast });
  useEffect(() => {
    latest.current = { action, options, router, toast };
  });

  const run = useCallback(async (input: I): Promise<ActionResult<T>> => {
    setInFlight((count) => count + 1);
    setError(null);
    setFieldErrors(NO_FIELD_ERRORS);
    let result: ActionResult<T>;
    try {
      result = await latest.current.action(input);
    } catch {
      result = { ok: false, error: GENERIC_ERROR };
    }
    setInFlight((count) => count - 1);

    const { options: opts, router: nav, toast: notify } = latest.current;
    if (result.ok) {
      const message = typeof opts?.successMessage === 'function' ? opts.successMessage(result.data) : opts?.successMessage;
      if (message) notify.success(message);
      opts?.onSuccess?.(result.data);
      const target = redirectTarget(result.data);
      if (target) nav.push(target);
      return result;
    }
    const fields = result.fieldErrors ?? NO_FIELD_ERRORS;
    setError(result.error);
    setFieldErrors(fields);
    notify.error(result.error);
    opts?.onError?.(result.error, fields);
    return result;
  }, []);

  return { run, pending: inFlight > 0, fieldErrors, error };
}
