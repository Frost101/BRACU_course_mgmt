'use client';

import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useAction } from '@/components/ui/use-action';
import { FormAlert } from '@/components/auth/form-alert';
import { createAssistant, type EmailOutcome } from '@/server/actions/staff';

export type ShownPassword = {
  title: string;
  name: string;
  email: string;
  password: string;
  /** Null when no email was part of the action. */
  emailed: EmailOutcome | null;
};

export function AddAssistantDialog({
  emailReady,
  onClose,
  onCreated,
}: {
  emailReady: boolean;
  onClose: () => void;
  onCreated: (shown: ShownPassword) => void;
}) {
  const formId = useId();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [sendEmail, setSendEmail] = useState(false);
  const { run, pending, fieldErrors } = useAction(createAssistant);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const result = await run({ name, email, sendEmail: sendEmail && emailReady });
    if (result.ok) {
      onCreated({
        title: 'Assistant added',
        name: result.data.name,
        email: result.data.email,
        password: result.data.password,
        emailed: result.data.emailed,
      });
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Add assistant"
      description="Creates an account with a generated password. They must choose a new one when they first sign in."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            Add assistant
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Name" error={fieldErrors.name}>
          <Input value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" data-autofocus="" />
        </Field>
        <Field label="Email" error={fieldErrors.email}>
          <Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="off" />
        </Field>
        <Switch
          checked={sendEmail && emailReady}
          onChange={setSendEmail}
          disabled={!emailReady}
          label="Email it to them"
          description={emailReady ? 'Sends the password and a sign-in link.' : 'Email is not set up, so you will share the password yourself.'}
        />
      </form>
    </Dialog>
  );
}

export function PasswordShownDialog({ shown, onClose }: { shown: ShownPassword; onClose: () => void }) {
  return (
    <Dialog
      open
      onClose={onClose}
      title={shown.title}
      description={`${shown.name}, ${shown.email}`}
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-canvas-subtle px-4 py-3">
          <code className="font-mono text-base font-semibold tracking-wide break-all text-fg select-all">{shown.password}</code>
          <CopyButton text={shown.password} label="Copy password" />
        </div>
        <p className="text-sm text-fg-muted">
          This password is shown once. They must change it when they sign in, and any older sessions have ended.
        </p>
        {shown.emailed === 'sent' ? <FormAlert tone="success">Emailed to {shown.email}.</FormAlert> : null}
        {shown.emailed === 'failed' ? (
          <FormAlert tone="warning">The email could not be sent. Copy the password and share it yourself.</FormAlert>
        ) : null}
      </div>
    </Dialog>
  );
}
