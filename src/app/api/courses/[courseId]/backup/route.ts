import { checkCourseAccess } from '@/lib/auth/guards';
import { courseFileStem, fileResponse } from '@/lib/http';
import { backupCounts, exportCourseBackup, gzipJson, recordBackup } from '@/server/services/backup';

export async function GET(_request: Request, { params }: { params: Promise<{ courseId: string }> }): Promise<Response> {
  const { courseId } = await params;
  const access = await checkCourseAccess(courseId, 'manage', { allowArchived: true });
  if (access === null) return new Response('Not found', { status: 404 });

  const snapshot = await exportCourseBackup(courseId);
  const body = gzipJson(snapshot);
  await recordBackup({
    courseId,
    actor: { type: 'staff', id: access.staff.id },
    action: 'backup.course',
    counts: backupCounts([snapshot]),
    bytes: body.byteLength,
  });
  return fileResponse(body, `${courseFileStem(access.course)}-backup.json.gz`, 'application/gzip');
}
