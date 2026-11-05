'use client';

import { useMemo } from 'react';
import {
  type EmailTemplates,
  type TemplateKind,
  type TemplateText,
} from '@/lib/email-templates/model';
import { renderStudentEmail } from '@/lib/email-templates/render';
import { sampleDataFor } from '@/lib/email-templates/sample';

export const SAMPLE_LINK = 'https://portal.example.test/me/sample';

/** The templates as the editor holds them now, with the draft banner and footer. Empty means default. */
export function draftTemplates(kind: TemplateKind, draft: TemplateText, header: string, footer: string): EmailTemplates {
  const out: EmailTemplates = { [kind]: { subject: draft.subject, body: draft.body } };
  if (header.trim() !== '') out.header = header.trim();
  if (footer.trim() !== '') out.footer = footer.trim();
  return out;
}

type Props = {
  kind: TemplateKind;
  draft: TemplateText;
  header: string;
  footer: string;
  teacherName: string;
};

/** The email as a student gets it, built by the same function that sends it, with sample data. */
export function EmailPreview({ kind, draft, header, footer, teacherName }: Props) {
  const content = useMemo(
    () => renderStudentEmail(sampleDataFor(kind, teacherName, SAMPLE_LINK), draftTemplates(kind, draft, header, footer)),
    [kind, draft, header, footer, teacherName],
  );
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[13px] leading-5 text-fg-muted">
        Preview with sample data. <span className="font-medium text-fg">Subject:</span> {content.subject}
      </p>
      <iframe
        title="Email preview"
        sandbox=""
        srcDoc={content.html}
        className="h-[28rem] w-full rounded-lg border border-line bg-white lg:h-[34rem]"
      />
    </div>
  );
}
