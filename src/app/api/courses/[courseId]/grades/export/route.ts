import {
  buildGradeSheet,
  buildMarksSheet,
  buildSummary,
  marksCsvRows,
  marksXlsxRows,
  sheetCsvRows,
  sheetXlsxRows,
  summaryXlsxRows,
} from '@/components/grades/sheet';
import { checkCourseAccess } from '@/lib/auth/guards';
import { toCsv } from '@/lib/csv';
import { getEnv } from '@/lib/env';
import { courseFileStem, fileResponse, safeFilename } from '@/lib/http';
import { buildXlsx } from '@/lib/xlsx/write';
import { computeBundle, loadCourseBundle } from '@/server/queries/course-bundle';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const CSV_MIME = 'text/csv; charset=utf-8';
const NO_STORE = { 'Cache-Control': 'private, no-store' };

function notFoundResponse(): Response {
  return new Response('Not found', { status: 404, headers: NO_STORE });
}

function badRequest(): Response {
  return new Response('Bad request', { status: 400, headers: NO_STORE });
}

export async function GET(request: Request, { params }: { params: Promise<{ courseId: string }> }): Promise<Response> {
  const { courseId } = await params;
  const url = new URL(request.url);
  const kind = url.searchParams.get('kind') ?? 'sheet';
  const access = await checkCourseAccess(courseId, kind === 'marks' ? 'marks' : 'manage', { allowArchived: true });
  if (access === null) return notFoundResponse();

  const format = url.searchParams.get('format') ?? 'xlsx';
  if ((kind !== 'sheet' && kind !== 'marks') || (format !== 'csv' && format !== 'xlsx')) return badRequest();

  const bundle = await loadCourseBundle(courseId);
  const { grades, attendance } = computeBundle(bundle, 'staff');
  const institution = getEnv().institutionName;
  const { course } = bundle;
  const stem = courseFileStem(course);

  if (kind === 'sheet') {
    const sheet = buildGradeSheet({ students: bundle.students, components: bundle.components, grades, attendance });
    if (format === 'csv') {
      return fileResponse(toCsv(sheetCsvRows(sheet), { bom: true }), `${stem}-grades.csv`, CSV_MIME);
    }
    const summary = buildSummary(grades);
    const widths = [6, 14, 28, ...sheet.columns.map(() => 14), 12, 12, 10, 8, 10, 12];
    const bytes = buildXlsx([
      { name: 'Grade sheet', rows: sheetXlsxRows(sheet, institution, course), colWidths: widths },
      { name: 'Summary', rows: summaryXlsxRows(summary, institution, course), colWidths: [14, 12, 14] },
    ]);
    return fileResponse(bytes, `${stem}-grades.xlsx`, XLSX_MIME);
  }

  const requested = url.searchParams.get('component');
  const component =
    requested === null || requested === '' ? bundle.components[0] : bundle.components.find((entry) => entry.id === requested);
  if (!component) return notFoundResponse();

  const componentScores: Record<string, number> = {};
  for (const student of bundle.students) {
    const found = grades.results[student.enrollmentId]?.components.find((c) => c.componentId === component.id);
    if (found) componentScores[student.enrollmentId] = found.score;
  }
  const componentItems = bundle.items.filter((item) => item.componentId === component.id);
  const itemIds = new Set(componentItems.map((item) => item.id));
  const marksSheet = buildMarksSheet({
    component,
    items: componentItems,
    students: bundle.students,
    marks: bundle.marks.filter((mark) => itemIds.has(mark.itemId)),
    componentScores,
  });
  const fileName = `${stem}-${safeFilename(component.name.trim().replace(/\s+/g, '-'))}-marks`;
  if (format === 'csv') {
    return fileResponse(toCsv(marksCsvRows(marksSheet), { bom: true }), `${fileName}.csv`, CSV_MIME);
  }
  const widths = [6, 14, 28, ...marksSheet.columns.map(() => 14), 16];
  const bytes = buildXlsx([
    { name: marksSheet.componentName, rows: marksXlsxRows(marksSheet, institution, course), colWidths: widths },
  ]);
  return fileResponse(bytes, `${fileName}.xlsx`, XLSX_MIME);
}
