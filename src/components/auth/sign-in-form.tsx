'use client';

import Link from 'next/link';
import { useActionState, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { routes } from '@/lib/routes';
import { signInStaff, signInStudent, type AuthFormState } from '@/server/actions/auth';
import { FormAlert } from './form-alert';
import { PasswordField } from './password-field';

const INITIAL: AuthFormState = {};

/**
 * The sign-in actions return the raw validation message for empty fields. Show a plain one instead and
 * keep the server's own text for the generic error (wrong password, too many attempts).
 */
function bannerOf(state: AuthFormState): string | null {
  if (state.error === undefined) return null;
  return state.fieldErrors !== undefined && Object.keys(state.fieldErrors).length > 0 ? null : state.error;
}

export function StudentSignInForm() {
  const [state, formAction, pending] = useActionState(signInStudent, INITIAL);
  // Controlled so the ID survives the form reset that follows a failed submit.
  const [identifier, setIdentifier] = useState('');
  const banner = bannerOf(state);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      {banner !== null ? <FormAlert>{banner}</FormAlert> : null}
      <Field label="Email or student ID" error={state.fieldErrors?.identifier ? 'Enter your email or student ID.' : null}>
        <Input
          name="identifier"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          maxLength={254}
          value={identifier}
          onChange={(event) => setIdentifier(event.target.value)}
        />
      </Field>
      <PasswordField
        label="Password"
        name="password"
        autoComplete="current-password"
        error={state.fieldErrors?.password ? 'Enter your password.' : null}
      />
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Checkbox name="remember" label="Keep me signed in" />
        <Link href={routes.forgot()} className="text-sm font-medium text-primary-ink hover:underline">
          Forgot password?
        </Link>
      </div>
      <Button type="submit" loading={pending} className="w-full">
        Sign in
      </Button>
    </form>
  );
}

export function StaffSignInForm() {
  const [state, formAction, pending] = useActionState(signInStaff, INITIAL);
  const [email, setEmail] = useState('');
  const banner = bannerOf(state);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      {banner !== null ? <FormAlert>{banner}</FormAlert> : null}
      <Field label="Email" error={state.fieldErrors?.email ? 'Enter your email.' : null}>
        <Input
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          maxLength={254}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </Field>
      <PasswordField
        label="Password"
        name="password"
        autoComplete="current-password"
        error={state.fieldErrors?.password ? 'Enter your password.' : null}
      />
      <Button type="submit" loading={pending} className="w-full">
        Sign in
      </Button>
      <p className="text-center text-sm">
        <Link href={routes.staffForgot()} className="font-medium text-primary-ink hover:underline">
          Forgot password?
        </Link>
      </p>
    </form>
  );
}
