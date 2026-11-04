'use client';

import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { useAction } from '@/components/ui/use-action';
import { changePassword } from '@/server/actions/auth';
import { FormAlert } from './form-alert';
import { PasswordField } from './password-field';

export type ChangePasswordFormProps = {
  /** The account's email or student ID. Rendered as a hidden username field so password managers save the right entry. */
  username?: string;
  /** Minimum length shown in the hint. Students 8, staff 12. */
  minLength?: number;
  submitLabel?: string;
  /** Replaces the default column layout classes of the form. */
  className?: string;
};

/** Current, new and confirm password. On success useAction follows the redirectTo the action returns. */
export function ChangePasswordForm({ username, minLength = 8, submitLabel = 'Change password', className }: ChangePasswordFormProps) {
  const { run, pending, fieldErrors, error } = useAction(changePassword, { successMessage: 'Password changed.' });
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const hasFieldErrors = Object.keys(fieldErrors).length > 0;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run({ currentPassword, newPassword, confirmPassword });
  }

  return (
    <form onSubmit={onSubmit} className={className ?? 'flex flex-col gap-4'}>
      {username !== undefined ? (
        <input type="text" name="username" value={username} autoComplete="username" readOnly hidden />
      ) : null}
      {error !== null && !hasFieldErrors ? <FormAlert>{error}</FormAlert> : null}
      <PasswordField
        label="Current password"
        name="currentPassword"
        autoComplete="current-password"
        value={currentPassword}
        onChange={setCurrentPassword}
        error={fieldErrors.currentPassword ?? null}
      />
      <PasswordField
        label="New password"
        name="newPassword"
        autoComplete="new-password"
        hint={`At least ${minLength} characters.`}
        value={newPassword}
        onChange={setNewPassword}
        error={fieldErrors.newPassword ?? null}
      />
      <PasswordField
        label="Confirm new password"
        name="confirmPassword"
        autoComplete="new-password"
        value={confirmPassword}
        onChange={setConfirmPassword}
        error={fieldErrors.confirmPassword ?? null}
      />
      <Button type="submit" loading={pending} className="w-full sm:w-auto sm:self-start">
        {submitLabel}
      </Button>
    </form>
  );
}
