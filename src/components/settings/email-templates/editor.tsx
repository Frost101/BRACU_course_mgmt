'use client';

import { useState } from 'react';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  DEFAULT_FOOTER,
  DEFAULT_HEADER,
  effectiveTemplate,
  KIND_LABELS,
  resolveBranding,
  TEMPLATE_KINDS,
  type EmailTemplates,
  type TemplateKind,
  type TemplateText,
} from '@/lib/email-templates/model';
import { BrandingSection } from './branding-section';
import { TemplateSection } from './template-section';

type Section = TemplateKind | 'branding';

type Props = {
  initial: EmailTemplates;
  teacherName: string;
  ownerEmail: string;
  emailConfigured: boolean;
};

function draftsFrom(templates: EmailTemplates): Record<TemplateKind, TemplateText> {
  return {
    credentials: effectiveTemplate('credentials', templates),
    marks: effectiveTemplate('marks', templates),
    report: effectiveTemplate('report', templates),
    attendance: effectiveTemplate('attendance', templates),
  };
}

/** Drafts live here, so switching sections keeps unsaved text. */
export function EmailTemplatesEditor({ initial, teacherName, ownerEmail, emailConfigured }: Props) {
  const [section, setSection] = useState<Section>('credentials');
  const [saved, setSaved] = useState<EmailTemplates>(initial);
  const [drafts, setDrafts] = useState(() => draftsFrom(initial));
  const [branding, setBranding] = useState(() => resolveBranding(initial));

  const options = [
    ...TEMPLATE_KINDS.map((kind) => ({ value: kind as Section, label: KIND_LABELS[kind] })),
    { value: 'branding' as Section, label: 'Banner and footer' },
  ];

  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl options={options} value={section} onChange={setSection} aria-label="Email to edit" className="self-start" />
      {section === 'branding' ? (
        <BrandingSection
          header={branding.header}
          footer={branding.footer}
          onChange={(header, footer) => setBranding({ header, footer })}
          saved={saved}
          onSaved={setSaved}
          teacherName={teacherName}
        />
      ) : (
        <TemplateSection
          key={section}
          kind={section}
          draft={drafts[section]}
          onDraft={(next) => setDrafts((all) => ({ ...all, [section]: next }))}
          saved={saved}
          onSaved={setSaved}
          header={branding.header === '' ? DEFAULT_HEADER : branding.header}
          footer={branding.footer === '' ? DEFAULT_FOOTER : branding.footer}
          teacherName={teacherName}
          emailConfigured={emailConfigured}
          ownerEmail={ownerEmail}
        />
      )}
    </div>
  );
}
