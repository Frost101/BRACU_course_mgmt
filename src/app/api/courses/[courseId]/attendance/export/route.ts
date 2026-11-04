import { buildReportData, reportCells, toCsvRows, uploadCells } from '@/components/attendance/report';
import { checkCourseAccess } from '@/lib/auth/guards';
import { toCsv } from '@/lib/csv';
import { getEnv } from '@/lib/env';
import { courseFileStem, fileResponse } from '@/lib/http';
import { buildXlsx, type XlsxCell } from '@/lib/xlsx/write';
import { computeBundle, loadCourseBundle } from '@/server/queries/course-bundle';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const CSV_MIME = 'text/csv; charset=utf-8';

function notFoundResponse(): Response {
  return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function GET(request: Request, { params }: { params: Promise<{ courseId: string }> }): Promise<Response> {
  const { courseId } = await params;
  const access = await checkCourseAccess(courseId, 'attendance', { allowArchived: true });
  if (access === null) return notFoundResponse();

  const url = new URL(request.url);
  const kind = url.searchParams.get('kind') ?? 'report';
  const format = url.searchParams.get('format') ?? 'xlsx';
  if ((kind !== 'report' && kind !== 'upload') || (format !== 'csv' && format !== 'xlsx')) {
    return new Response('Bad request', { status: 400, headers: { 'Cache-Control': 'private, no-store' } });
  }

  const bundle = await loadCourseBundle(courseId);
  const { attendance } = computeBundle(bundle, 'staff');
  const institution = getEnv().institutionName;
  const active = bundle.students
    .filter((s) => s.status === 'active')
    .map((s) => ({ enrollmentId: s.enrollmentId, studentCode: s.studentCode, name: s.name }));
  const counted = bundle.sessions
    .filter((s) => s.counts)
    .map((s) => ({ id: s.id, date: s.date, label: s.label }));
  const { course } = bundle;

  let rows: XlsxCell[][];
  let sheetName: string;
  let widths: number[];
  if (kind === 'report') {
    const data = buildReportData({
      institution,
      course,
      students: active,
      sessions: counted,
      heldSessionIds: attendance.heldSessionIds,
      records: bundle.attendance,
      summaries: attendance.students,
      config: bundle.settings.attendance,
    });
    rows = reportCells(data);
    sheetName = 'Attendance Report';
    widths = [6, 14, 28, ...data.columns.map(() => 12), 14, 10, 12, 12];
  } else {
    rows = uploadCells({
      institution,
      course,
      students: active,
      sessions: counted,
      heldSessionIds: attendance.heldSessionIds,
      records: bundle.attendance,
      config: bundle.settings.attendance,
    });
    sheetName = 'Attendance';
    widths = [16, 28, ...attendance.heldSessionIds.map(() => 12)];
  }

  const stem = `${courseFileStem(course)}-attendance${kind === 'upload' ? '-upload' : ''}`;
  if (format === 'csv') {
    return fileResponse(toCsv(toCsvRows(rows), { bom: true }), `${stem}.csv`, CSV_MIME);
  }
  return fileResponse(buildXlsx([{ name: sheetName, rows, colWidths: widths }]), `${stem}.xlsx`, XLSX_MIME);
}
