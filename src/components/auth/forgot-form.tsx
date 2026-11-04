'use client';

import Link from 'next/link';
import { useActionState, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { routes } from '@/lib/routes';
import { requestPasswordReset, type AuthFormState } from '@/server/actions/auth';
import { FormAlert } from './form-alert';

const INITIAL: AuthFormState = {};

/** Shared by /forgot (students) and /staff/forgot. After a submit it shows the same message for every address. */
export function ForgotForm({ userType }: { userType: 'student' | 'staff' }) {
  const [state, formAction, pending] = useActionState(requestPasswordReset, INITIAL);
  const [email, setEmail] = useState('');
  const backHref = userType === 'staff' ? routes.staffLogin() : routes.home();

  if (state.done) {
    return (
      <div className="flex flex-col gap-5">
        <FormAlert tone="success">{state.message ?? 'If that email has an account, a reset link is on its way.'}</FormAlert>
        <p className="text-sm leading-6 text-fg-muted">The link works once and expires in 30 minutes. Check your spam folder if it does not arrive.</p>
        <Link href={backHref} className="text-sm font-medium text-primary-ink hover:underline">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="userType" value={userType} />
      {state.error !== undefined && state.fieldErrors?.email === undefined ? <FormAlert>{state.error}</FormAlert> : null}
      <Field label="Email" error={state.fieldErrors?.email ?? null} hint="Use the email address on your account.">
        <Input
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          maxLength={254}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </Field>
      <Button type="submit" loading={pending} className="w-full">
        Send reset link
      </Button>
      <p className="text-center text-sm">
        <Link href={backHref} className="font-medium text-primary-ink hover:underline">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
