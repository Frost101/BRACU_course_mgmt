'use client';

import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useAction } from '@/components/ui/use-action';
import { createSession, updateSession } from '@/server/actions/attendance';

export type SessionDraft = { id: string | null; date: string; label: string; topic: string };

/** Mount it only while it should be open: the form starts fresh each time. */
export function SessionDialog({
  courseId,
  draft,
  onClose,
}: {
  courseId: string;
  draft: SessionDraft;
  onClose: () => void;
}) {
  const formId = useId();
  const [date, setDate] = useState(draft.date);
  const [label, setLabel] = useState(draft.label);
  const [topic, setTopic] = useState(draft.topic);
  const creating = draft.id === null;
  const create = useAction(createSession, { onSuccess: onClose });
  const update = useAction(updateSession, { onSuccess: onClose });
  const { pending, fieldErrors } = creating ? create : update;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (draft.id === null) void create.run({ courseId, date, label, topic });
    else void update.run({ courseId, sessionId: draft.id, date, label, topic });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={creating ? 'New class' : 'Edit class'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            {creating ? 'Add class' : 'Save'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Date" error={fieldErrors.date}>
          <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
        </Field>
        <Field label="Label" error={fieldErrors.label}>
          <Input value={label} onChange={(event) => setLabel(event.target.value)} maxLength={40} required data-autofocus="" />
        </Field>
        <Field label="Topic" hint="Optional." error={fieldErrors.topic}>
          <Input value={topic} onChange={(event) => setTopic(event.target.value)} maxLength={200} />
        </Field>
      </form>
    </Dialog>
  );
}
