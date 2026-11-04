import { Download } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { buttonClasses } from '@/components/ui/button-styles';
import { PageHeader } from '@/components/ui/page-header';
import { requireOwner } from '@/lib/auth/guards';
import { formatDateTime } from '@/lib/dates';
import { getEnv } from '@/lib/env';
import { routes } from '@/lib/routes';
import { LAST_BACKUP_KEY, readNumberSetting } from '@/server/services/backup';

export const metadata = { title: 'Backup' };

export default async function BackupPage() {
  await requireOwner();
  const last = await readNumberSetting(LAST_BACKUP_KEY);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Backup" description="Keep a copy of every course outside this site." />
      <Card title="All courses" description="One file with settings, assessments, students, marks and attendance for every course.">
        <div className="flex flex-col gap-4">
          <div>
            <a href={routes.apiBackup()} download className={buttonClasses('primary', 'md')}>
              <Download aria-hidden="true" />
              Download all courses
            </a>
          </div>
          <p className="text-sm text-fg-muted">
            {last === null ? 'No backup has been made yet.' : `Last backup: ${formatDateTime(last, getEnv().timezone)}.`}
          </p>
          <p className="text-[13px] leading-5 text-fg-muted">
            The file holds student names, IDs and marks. Keep it private. It does not hold passwords. Restoring from a file is not
            available yet. When email is set up, a backup also arrives by email every Sunday.
          </p>
        </div>
      </Card>
    </div>
  );
}
