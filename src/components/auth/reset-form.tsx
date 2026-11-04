'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { routes } from '@/lib/routes';
import { resetPassword, type AuthFormState } from '@/server/actions/auth';
import { FormAlert } from './form-alert';
import { PasswordField } from './password-field';

const INITIAL: AuthFormState = {};

/** Shared by /reset (students) and /staff/reset. The token comes from the URL, read on the server. */
export function ResetForm({ token, userType }: { token: string; userType: 'student' | 'staff' }) {
  const [state, formAction, pending] = useActionState(resetPassword, INITIAL);
  const forgotHref = userType === 'staff' ? routes.staffForgot() : routes.forgot();
  const minimum = userType === 'staff' ? 12 : 8;
  const hasFieldErrors = state.fieldErrors !== undefined && Object.keys(state.fieldErrors).length > 0;
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="userType" value={userType} />
      {state.error !== undefined && !hasFieldErrors ? (
        <FormAlert>
          {state.error}{' '}
          <Link href={forgotHref} className="underline">
            Request a new link
          </Link>
        </FormAlert>
      ) : null}
      <PasswordField
        label="New password"
        name="password"
        autoComplete="new-password"
        hint={`At least ${minimum} characters.`}
        error={state.fieldErrors?.password ?? null}
        autoFocus
      />
      <PasswordField label="Confirm new password" name="confirm" autoComplete="new-password" error={state.fieldErrors?.confirm ?? null} />
      <Button type="submit" loading={pending} className="w-full">
        Set new password
      </Button>
    </form>
  );
}
