import { notFound } from 'next/navigation';
import { PrintHeader } from '@/components/grades/print-header';
import { buildMarksSheet } from '@/components/grades/sheet';
import { requireCourseAccess } from '@/lib/auth/guards';
import { formatDateLong, todayISO } from '@/lib/dates';
import { getEnv } from '@/lib/env';
import { fmt } from '@/lib/format';
import { computeBundle, loadCourseBundle } from '@/server/queries/course-bundle';

export const metadata = { title: 'Marks sheet' };

const BASE_CSS = `
.marks-print { font-size: 12px; }
.marks-print table { width: 100%; border-collapse: collapse; }
.marks-print th, .marks-print td { border: 1px solid var(--line-strong); padding: 2px 6px; text-align: right; }
.marks-print th { background: var(--canvas-subtle); font-weight: 600; vertical-align: bottom; }
.marks-print td.left, .marks-print th.left { text-align: left; }
.marks-print thead { display: table-header-group; }
.marks-print tr { break-inside: avoid; }
.marks-print td.score { font-weight: 700; }
@media print {
  .marks-print { font-size: 11px; }
  .marks-print th { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;

const LANDSCAPE_CSS = `
@page { size: A4 landscape; margin: 10mm 10mm; }
.print-page { max-width: 277mm !important; }
`;

// Wide marks sheets print sideways.
const LANDSCAPE_FROM = 6;

export default async function PrintMarksPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { courseId } = await params;
  await requireCourseAccess(courseId, 'marks');
  const query = await searchParams;
  const bundle = await loadCourseBundle(courseId);

  const requested = typeof query.component === 'string' && query.component !== '' ? query.component : null;
  const component =
    requested === null ? bundle.components[0] : bundle.components.find((entry) => entry.id === requested);
  if (!component) notFound();

  const { grades } = computeBundle(bundle, 'staff');
  const componentScores: Record<string, number> = {};
  for (const student of bundle.students) {
    const found = grades.results[student.enrollmentId]?.components.find((c) => c.componentId === component.id);
    if (found) componentScores[student.enrollmentId] = found.score;
  }
  const componentItems = bundle.items.filter((item) => item.componentId === component.id);
  const itemIds = new Set(componentItems.map((item) => item.id));
  const sheet = buildMarksSheet({
    component,
    items: componentItems,
    students: bundle.students,
    marks: bundle.marks.filter((mark) => itemIds.has(mark.itemId)),
    componentScores,
  });
  const env = getEnv();

  return (
    <article className="marks-print">
      <style>{BASE_CSS + (sheet.columns.length >= LANDSCAPE_FROM ? LANDSCAPE_CSS : '')}</style>
      <PrintHeader institution={env.institutionName} title={`${component.name} marks`} course={bundle.course} />

      {sheet.rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-fg-muted">There are no active students in this course.</p>
      ) : (
        <div className="overflow-x-auto">
          <table>
            <thead>
              <tr>
                <th className="left">Sl</th>
                <th className="left">ID</th>
                <th className="left">Name</th>
                {sheet.columns.map((column) => (
                  <th key={column.id}>{column.heading}</th>
                ))}
                <th>{sheet.scoreHeading}</th>
              </tr>
            </thead>
            <tbody>
              {sheet.rows.map((row) => (
                <tr key={row.sl}>
                  <td className="left">{row.sl}</td>
                  <td className="left" style={{ fontFamily: 'var(--font-geist-mono, monospace)' }}>
                    {row.studentCode}
                  </td>
                  <td className="left" style={{ whiteSpace: 'nowrap' }}>
                    {row.name}
                  </td>
                  {row.cells.map((cell, index) => (
                    <td key={sheet.columns[index]?.id ?? index}>{fmt(cell)}</td>
                  ))}
                  <td className="score">{fmt(row.score)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <footer className="mt-3 text-[11px] text-fg-muted">
        <p>A blank cell means no mark is entered. Printed {formatDateLong(todayISO(env.timezone))}.</p>
      </footer>
    </article>
  );
}
