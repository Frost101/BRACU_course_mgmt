'use client';

import { RotateCcw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useConfirm } from '@/components/ui/confirm';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useAction } from '@/components/ui/use-action';
import {
  DEFAULT_FOOTER,
  DEFAULT_HEADER,
  isBrandingCustom,
  LIMITS,
  resolveBranding,
  withBranding,
  type EmailTemplates,
} from '@/lib/email-templates/model';
import { saveEmailBranding } from '@/server/actions/email-templates';
import { EmailPreview } from './preview';

type Props = {
  header: string;
  footer: string;
  onChange: (header: string, footer: string) => void;
  saved: EmailTemplates;
  onSaved: (next: EmailTemplates) => void;
  teacherName: string;
};

const oneLineError = (value: string, max: number): string | null => {
  if (value.length > max) return `Use at most ${max} characters.`;
  return /[\r\n]/.test(value) ? 'Keep this on one line.' : null;
};

export function BrandingSection({ header, footer, onChange, saved, onSaved, teacherName }: Props) {
  const confirm = useConfirm();
  const action = useAction(saveEmailBranding, { successMessage: 'Banner and footer saved.' });
  const current = resolveBranding(saved);
  const custom = isBrandingCustom(saved);
  const h = header.trim() === '' ? DEFAULT_HEADER : header.trim();
  const f = footer.trim() === '' ? DEFAULT_FOOTER : footer.trim();
  const dirty = h !== current.header || f !== current.footer;
  const headerError = oneLineError(header, LIMITS.header) ?? action.fieldErrors.header ?? null;
  const footerError = oneLineError(footer, LIMITS.footer) ?? action.fieldErrors.footer ?? null;

  async function persist(nextHeader: string, nextFooter: string) {
    const result = await action.run({ header: nextHeader, footer: nextFooter });
    if (result.ok) onSaved(withBranding(saved, nextHeader, nextFooter));
    return result.ok;
  }

  async function onReset() {
    const yes = await confirm({
      title: 'Reset the banner and footer?',
      body: 'Every email goes back to the default banner and footer.',
      confirmLabel: 'Reset',
      tone: 'danger',
    });
    if (!yes) return;
    if (custom && !(await persist('', ''))) return;
    onChange(DEFAULT_HEADER, DEFAULT_FOOTER);
  }

  return (
    <Card
      title="Banner and footer"
      description="The blue bar at the top and the line at the bottom of every email the portal sends."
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
          <Field label="Banner" hint="Plain text. Leave it empty to use the default." error={headerError}>
            <Input
              value={header}
              maxLength={LIMITS.header}
              placeholder={DEFAULT_HEADER}
              onChange={(event) => onChange(event.target.value, footer)}
            />
          </Field>
          <Field label="Footer" hint="Plain text. Leave it empty to use the default." error={footerError}>
            <Input
              value={footer}
              maxLength={LIMITS.footer}
              placeholder={DEFAULT_FOOTER}
              onChange={(event) => onChange(header, event.target.value)}
            />
          </Field>
          <p className="text-[13px] leading-5 text-fg-muted">
            This applies to the student emails and to password reset, staff welcome, email changed, test and backup emails.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={() => void persist(header, footer)}
              loading={action.pending}
              disabled={!dirty || headerError !== null || footerError !== null}
            >
              Save
            </Button>
            <Button
              variant="secondary"
              onClick={() => void onReset()}
              disabled={!custom && h === DEFAULT_HEADER && f === DEFAULT_FOOTER}
            >
              <RotateCcw aria-hidden="true" />
              Reset to default
            </Button>
          </div>
        </div>
        <div className="lg:sticky lg:top-4">
          <EmailPreview
            kind="attendance"
            draft={{
              subject: 'Preview',
              body: 'Hi {name},\n\nThis is how the banner and footer look around your message.\n\n{button}\n\n{teacher}',
            }}
            header={header}
            footer={footer}
            teacherName={teacherName}
          />
        </div>
      </div>
    </Card>
  );
}
