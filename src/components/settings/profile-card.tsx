'use client';

import { useId, useState, type FormEvent } from 'react';
import { PasswordField } from '@/components/auth/password-field';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useAction } from '@/components/ui/use-action';
import { changeEmail, updateProfileName } from '@/server/actions/account';

export function ProfileCard({ name, email }: { name: string; email: string }) {
  const [value, setValue] = useState(name);
  const [emailOpen, setEmailOpen] = useState(false);
  const { run, pending, fieldErrors } = useAction(updateProfileName, { successMessage: 'Name saved.' });

  function submit(event: FormEvent) {
    event.preventDefault();
    void run({ name: value });
  }

  return (
    <Card title="Profile" description="Your name appears in the audit log and in emails.">
      <div className="flex flex-col gap-5">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field label="Name" error={fieldErrors.name} className="sm:max-w-sm">
            <Input value={value} onChange={(event) => setValue(event.target.value)} autoComplete="name" />
          </Field>
          <div>
            <Button type="submit" loading={pending} disabled={value.trim() === name}>
              Save name
            </Button>
          </div>
        </form>
        <div className="flex flex-wrap items-end justify-between gap-3 border-t border-line pt-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-fg">Sign-in email</p>
            <p className="text-sm break-all text-fg-muted">{email}</p>
          </div>
          <Button variant="secondary" onClick={() => setEmailOpen(true)}>
            Change email
          </Button>
        </div>
      </div>
      {emailOpen ? <ChangeEmailDialog onClose={() => setEmailOpen(false)} /> : null}
    </Card>
  );
}

function ChangeEmailDialog({ onClose }: { onClose: () => void }) {
  const formId = useId();
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const { run, pending, fieldErrors } = useAction(changeEmail, {
    successMessage: 'Email changed. Other devices were signed out.',
    onSuccess: onClose,
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    void run({ newEmail, currentPassword: password });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Change email"
      description="Use the new address to sign in. A notice goes to the old address and your other devices are signed out."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            Change email
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        <Field label="New email" error={fieldErrors.newEmail}>
          <Input type="email" value={newEmail} onChange={(event) => setNewEmail(event.target.value)} autoComplete="email" data-autofocus="" />
        </Field>
        <PasswordField
          label="Current password"
          name="currentPassword"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
          error={fieldErrors.currentPassword ?? null}
        />
      </form>
    </Dialog>
  );
}
