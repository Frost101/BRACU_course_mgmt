'use client';

import { RotateCcw, Send } from 'lucide-react';
import { useRef } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useConfirm } from '@/components/ui/confirm';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAction } from '@/components/ui/use-action';
import {
  DEFAULT_TEMPLATES,
  effectiveTemplate,
  isCustom,
  KIND_DESCRIPTIONS,
  KIND_LABELS,
  LIMITS,
  normalizeBody,
  placeholdersFor,
  safetyNetFor,
  validateTemplateText,
  withoutTemplate,
  withTemplate,
  type EmailTemplates,
  type TemplateKind,
  type TemplateText,
} from '@/lib/email-templates/model';
import { resetEmailTemplate, saveEmailTemplate, sendTestTemplate } from '@/server/actions/email-templates';
import { insertAt, insertBlock } from './insert';
import { EmailPreview } from './preview';

type Props = {
  kind: TemplateKind;
  draft: TemplateText;
  onDraft: (next: TemplateText) => void;
  saved: EmailTemplates;
  onSaved: (next: EmailTemplates) => void;
  header: string;
  footer: string;
  teacherName: string;
  emailConfigured: boolean;
  ownerEmail: string;
};

const NET_DETAILS: Record<TemplateKind, string> = {
  credentials: 'the login details',
  marks: 'the marks rows',
  report: 'the attendance and marks',
  attendance: 'the attendance rows',
};

export function TemplateSection({
  kind,
  draft,
  onDraft,
  saved,
  onSaved,
  header,
  footer,
  teacherName,
  emailConfigured,
  ownerEmail,
}: Props) {
  const confirm = useConfirm();
  const subjectRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const lastField = useRef<'subject' | 'body'>('body');

  const save = useAction(saveEmailTemplate, { successMessage: 'Email saved.' });
  const reset = useAction(resetEmailTemplate, { successMessage: 'Back to the default wording.' });
  const test = useAction(sendTestTemplate, { successMessage: (data) => `Test email sent to ${data.sentTo}.` });

  const base = DEFAULT_TEMPLATES[kind];
  const savedText = effectiveTemplate(kind, saved);
  const custom = isCustom(kind, saved);
  const normalized = { subject: draft.subject.trim(), body: normalizeBody(draft.body) };
  const dirty = normalized.subject !== savedText.subject || normalized.body !== savedText.body;
  const differsFromDefault = normalized.subject !== base.subject || normalized.body !== base.body;
  const errors = validateTemplateText(kind, draft);
  const hasErrors = Object.keys(errors).length > 0;
  const net = safetyNetFor(kind, draft.body);
  const placeholders = placeholdersFor(kind);

  function place(name: string, block: boolean) {
    const token = `{${name}}`;
    const useBody = block || lastField.current === 'body';
    const el: HTMLInputElement | HTMLTextAreaElement | null = useBody ? bodyRef.current : subjectRef.current;
    const value = useBody ? draft.body : draft.subject;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const next = block ? insertBlock(value, start, end, token) : insertAt(value, start, end, token);
    onDraft(useBody ? { ...draft, body: next.value } : { ...draft, subject: next.value });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(next.cursor, next.cursor);
    });
  }

  async function onSave() {
    const result = await save.run({ kind, subject: draft.subject, body: draft.body });
    if (result.ok) onSaved(withTemplate(saved, kind, normalized));
  }

  async function onReset() {
    const yes = await confirm({
      title: 'Reset to the default wording?',
      body: custom ? 'Your saved version of this email is removed.' : 'Your unsaved changes to this email are discarded.',
      confirmLabel: 'Reset',
      tone: 'danger',
    });
    if (!yes) return;
    if (custom) {
      const result = await reset.run({ kind });
      if (!result.ok) return;
      onSaved(withoutTemplate(saved, kind));
    }
    onDraft({ subject: base.subject, body: base.body });
  }

  return (
    <Card
      title={KIND_LABELS[kind]}
      description={KIND_DESCRIPTIONS[kind]}
      actions={
        <>
          {dirty ? <Badge tone="warning">Unsaved changes</Badge> : null}
          <Badge tone={custom ? 'primary' : 'neutral'} dot>
            {custom ? 'Custom version' : 'Default version'}
          </Badge>
        </>
      }
    >
      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <div className="flex flex-col gap-4">
          <Field label="Subject" error={errors.subject ?? save.fieldErrors.subject ?? null}>
            <Input
              ref={subjectRef}
              value={draft.subject}
              maxLength={LIMITS.subject}
              onFocus={() => (lastField.current = 'subject')}
              onChange={(event) => onDraft({ ...draft, subject: event.target.value })}
            />
          </Field>
          <Field
            label="Message"
            hint="Leave a blank line between paragraphs."
            error={errors.body ?? save.fieldErrors.body ?? null}
          >
            <Textarea
              ref={bodyRef}
              rows={14}
              value={draft.body}
              onFocus={() => (lastField.current = 'body')}
              onChange={(event) => onDraft({ ...draft, body: event.target.value })}
            />
          </Field>

          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-fg">Placeholders</p>
            <p className="text-[13px] leading-5 text-fg-muted">
              Click one to insert it where the cursor is. Names in braces are replaced for each student.
            </p>
            <PlaceholderChips items={placeholders} onPick={place} />
            <details className="text-[13px] leading-5 text-fg-muted">
              <summary className="cursor-pointer text-fg">What each one means</summary>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                {placeholders.map((p) => (
                  <div key={p.name} className="contents">
                    <dt className="font-mono text-fg">{`{${p.name}}`}</dt>
                    <dd>{p.description}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2">
                {'{details}'} and {'{button}'} go on a line of their own.
              </p>
            </details>
          </div>

          {net.details || net.button ? (
            <div className="rounded-lg bg-warning-soft px-3 py-2.5 text-[13px] leading-5 text-warning" role="note">
              {net.details ? (
                <p>
                  There is no {'{details}'} line, so {NET_DETAILS[kind]} will be added at the end.
                </p>
              ) : null}
              {net.button ? (
                <p>
                  There is no {'{button}'} or {'{link}'}, so the portal button will be added at the end.
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => void onSave()} loading={save.pending} disabled={hasErrors || !dirty}>
              Save
            </Button>
            <Button
              variant="secondary"
              onClick={() => void onReset()}
              loading={reset.pending}
              disabled={!custom && !differsFromDefault}
            >
              <RotateCcw aria-hidden="true" />
              Reset to default
            </Button>
            <Button
              variant="secondary"
              onClick={() =>
                void test.run({ kind, subject: draft.subject, body: draft.body, header, footer })
              }
              loading={test.pending}
              disabled={!emailConfigured || hasErrors}
            >
              <Send aria-hidden="true" />
              Send me a test
            </Button>
          </div>
          <p className="text-[13px] leading-5 text-fg-muted">
            {emailConfigured
              ? `The test goes to ${ownerEmail} and counts toward the daily limit. It shows what you see here, including unsaved changes.`
              : 'Email is not set up, so test emails are off. Add the SMTP settings first.'}
          </p>
        </div>

        <div className="lg:sticky lg:top-4">
          <EmailPreview kind={kind} draft={draft} header={header} footer={footer} teacherName={teacherName} />
        </div>
      </div>
    </Card>
  );
}

function PlaceholderChips({
  items,
  onPick,
}: {
  items: ReturnType<typeof placeholdersFor>;
  onPick: (name: string, block: boolean) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((p) => (
        <button
          key={p.name}
          type="button"
          title={p.description}
          // Keep the cursor in the field so the insert lands where the teacher left it.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onPick(p.name, p.block)}
          className={
            'rounded-md border px-2 py-1 font-mono text-xs transition-colors hover:bg-surface-2 ' +
            (p.block ? 'border-primary bg-primary-soft text-primary-ink' : 'border-line-strong bg-surface text-fg')
          }
        >
          {`{${p.name}}`}
        </button>
      ))}
    </div>
  );
}
