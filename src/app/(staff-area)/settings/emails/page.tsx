import { EmailTemplatesEditor } from '@/components/settings/email-templates/editor';
import { PageHeader } from '@/components/ui/page-header';
import { requireOwner } from '@/lib/auth/guards';
import { isEmailConfigured } from '@/lib/email/mailer';
import { readEmailTemplates } from '@/server/services/email-templates';

export const metadata = { title: 'Email templates' };

export default async function EmailTemplatesPage() {
  const owner = await requireOwner();
  const templates = await readEmailTemplates();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Email templates"
        description="Edit the emails students get: their login, marks, report and attendance warning."
      />
      <EmailTemplatesEditor
        initial={templates}
        teacherName={owner.name}
        ownerEmail={owner.email}
        emailConfigured={isEmailConfigured()}
      />
    </div>
  );
}
