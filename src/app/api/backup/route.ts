import { checkOwner } from '@/lib/auth/guards';
import { fileResponse } from '@/lib/http';
import {
  backupCounts,
  buildFullBackup,
  exportAllCourses,
  fullBackupFilename,
  gzipJson,
  recordBackup,
  todayForFilename,
} from '@/server/services/backup';

export async function GET(): Promise<Response> {
  const owner = await checkOwner();
  if (owner === null) return new Response('Not found', { status: 404 });

  const snapshots = await exportAllCourses();
  const body = gzipJson(buildFullBackup(snapshots, Date.now()));
  await recordBackup({
    courseId: null,
    actor: { type: 'staff', id: owner.id },
    action: 'backup.full',
    counts: backupCounts(snapshots),
    bytes: body.byteLength,
  });
  return fileResponse(body, fullBackupFilename(todayForFilename()), 'application/gzip');
}
