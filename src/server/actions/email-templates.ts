'use server';

import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { emailBudget, isEmailConfigured, sendMail, appLink } from '@/lib/email/mailer';
import {
  brandingInputSchema,
  isCustom,
  resetInputSchema,
  templateInputSchema,
  testInputSchema,
  withBranding,
  withoutTemplate,
  withTemplate,
  type EmailTemplates,
} from '@/lib/email-templates/model';
import { renderStudentEmail } from '@/lib/email-templates/render';
import { sampleDataFor } from '@/lib/email-templates/sample';
import { fail, ok } from '@/lib/result';
import { routes } from '@/lib/routes';
import { ownerAction } from '@/server/action-kit';
import { readEmailTemplates, saveEmailTemplates } from '@/server/services/email-templates';

const PAGE = '/settings/emails';
const SAMPLE_LINK = 'https://portal.example.test/';

export type SaveTemplateData = { custom: boolean };

async function record(staffId: string, action: string, summary: Record<string, string>): Promise<void> {
  await audit({ courseId: null, actorType: 'staff', actorId: staffId, action, summary: JSON.stringify(summary) });
}

/** Saves one email. A version equal to the default is not stored. */
export const saveEmailTemplate = ownerAction(
  templateInputSchema,
  async ({ input, staff }) => {
    const next = withTemplate(await readEmailTemplates(), input.kind, input);
    await saveEmailTemplates(next);
    await record(staff.id, 'settings.email_template.update', { kind: input.kind });
    revalidatePath(PAGE);
    return ok<SaveTemplateData>({ custom: isCustom(input.kind, next) });
  },
  { revalidate: false },
);

/** Goes back to the default wording for one email. */
export const resetEmailTemplate = ownerAction(
  resetInputSchema,
  async ({ input, staff }) => {
    const next = withoutTemplate(await readEmailTemplates(), input.kind);
    await saveEmailTemplates(next);
    await record(staff.id, 'settings.email_template.reset', { kind: input.kind });
    revalidatePath(PAGE);
    return ok(null);
  },
  { revalidate: false },
);

/** Saves the banner and footer. An empty value, or the default text, is not stored. */
export const saveEmailBranding = ownerAction(
  brandingInputSchema,
  async ({ input, staff }) => {
    const next = withBranding(await readEmailTemplates(), input.header, input.footer);
    await saveEmailTemplates(next);
    await record(staff.id, 'settings.email_branding.update', {});
    revalidatePath(PAGE);
    return ok<SaveTemplateData>({ custom: next.header !== undefined || next.footer !== undefined });
  },
  { revalidate: false },
);

/** Emails the owner the draft, rendered with sample data. Uses the daily limit and the email log. */
export const sendTestTemplate = ownerAction(
  testInputSchema,
  async ({ input, staff }) => {
    if (!isEmailConfigured()) return fail('Email is not set up.');
    const budget = await emailBudget();
    if (budget.remaining < 1) return fail('Daily email limit reached.');
    const draft: EmailTemplates = { [input.kind]: { subject: input.subject, body: input.body } };
    if (input.header !== '') draft.header = input.header;
    if (input.footer !== '') draft.footer = input.footer;
    const content = renderStudentEmail(sampleDataFor(input.kind, staff.name, appLink(routes.home()) ?? SAMPLE_LINK), draft);
    const result = await sendMail(
      { to: staff.email, ...content, subject: `[Test] ${content.subject}` },
      { courseId: null, kind: 'test' },
    );
    if (!result.ok) return fail(result.error ?? 'Could not send the test email.');
    return ok({ sentTo: staff.email });
  },
  { revalidate: false },
);
