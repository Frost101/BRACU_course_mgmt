import { checkCourseAccess } from '@/lib/auth/guards';
import { toCsv } from '@/lib/csv';
import { courseFileStem, fileResponse } from '@/lib/http';
import { loadCourseBundle } from '@/server/queries/course-bundle';

export async function GET(_request: Request, { params }: { params: Promise<{ courseId: string }> }): Promise<Response> {
  const { courseId } = await params;
  const access = await checkCourseAccess(courseId, 'manage', { allowArchived: true });
  if (access === null) return new Response('Not found', { status: 404 });

  const bundle = await loadCourseBundle(courseId);
  const rows = [
    ['Sl', 'ID', 'Name', 'Email', 'Status'],
    ...bundle.students.map((student) => [
      student.serial,
      student.studentCode,
      student.name,
      student.email ?? '',
      student.status === 'active' ? 'Active' : 'Withdrawn',
    ]),
  ];
  return fileResponse(toCsv(rows, { bom: true }), `${courseFileStem(access.course)}-students.csv`, 'text/csv; charset=utf-8');
}
