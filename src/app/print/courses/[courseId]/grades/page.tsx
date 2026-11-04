import { PrintHeader } from '@/components/grades/print-header';
import { buildGradeSheet, noBumpNote } from '@/components/grades/sheet';
import { requireCourseAccess } from '@/lib/auth/guards';
import { formatDateLong, todayISO } from '@/lib/dates';
import { getEnv } from '@/lib/env';
import { fmt } from '@/lib/format';
import { computeBundle, loadCourseBundle } from '@/server/queries/course-bundle';

export const metadata = { title: 'Final grade sheet' };

// A4 landscape: the print layout is portrait by default, so this page widens the sheet and sets the page size.
const PAGE_CSS = `
@page { size: A4 landscape; margin: 10mm 10mm; }
.print-page { max-width: 277mm !important; }
.grade-print { font-size: 12px; }
.grade-print table { width: 100%; border-collapse: collapse; }
.grade-print th, .grade-print td { border: 1px solid var(--line-strong); padding: 2px 5px; text-align: right; }
.grade-print th { background: var(--canvas-subtle); font-weight: 600; vertical-align: bottom; }
.grade-print td.left, .grade-print th.left { text-align: left; }
.grade-print thead { display: table-header-group; }
.grade-print tr { break-inside: avoid; }
.grade-print td.w { color: var(--fg-muted); }
.grade-print .weight { display: block; font-weight: 400; color: var(--fg-muted); }
@media print {
  .grade-print { font-size: 10px; }
  .grade-print th { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;

export default async function PrintGradesPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  await requireCourseAccess(courseId, 'manage');
  const bundle = await loadCourseBundle(courseId);
  const { grades, attendance } = computeBundle(bundle, 'staff');
  const env = getEnv();
  const sheet = buildGradeSheet({
    students: bundle.students,
    components: bundle.components,
    grades,
    attendance,
  });
  const note = noBumpNote(bundle.settings.grading);

  return (
    <article className="grade-print">
      <style>{PAGE_CSS}</style>
      <PrintHeader institution={env.institutionName} title="Final Grade Sheet" course={bundle.course} />

      {sheet.rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-fg-muted">There are no students in this course.</p>
      ) : (
        <div className="overflow-x-auto">
          <table>
            <thead>
              <tr>
                <th className="left">Sl</th>
                <th className="left">ID</th>
                <th className="left">Name</th>
                {sheet.columns.map((column) => (
                  <th key={column.id}>
                    {column.name}
                    <span className="weight">({fmt(column.weight)})</span>
                  </th>
                ))}
                <th>Total</th>
                <th>Rounded</th>
                <th>Grade</th>
                <th className="left">Suffix</th>
              </tr>
            </thead>
            <tbody>
              {sheet.rows.map((row) => (
                <tr key={row.enrollmentId}>
                  <td className="left">{row.sl}</td>
                  <td className="left" style={{ fontFamily: 'var(--font-geist-mono, monospace)' }}>
                    {row.studentCode}
                  </td>
                  <td className="left" style={{ whiteSpace: 'nowrap' }}>
                    {row.name}
                  </td>
                  {row.scores.map((score, index) => (
                    <td key={sheet.columns[index]?.id ?? index} className={row.withdrawn ? 'w' : undefined}>
                      {fmt(score)}
                    </td>
                  ))}
                  <td className={row.withdrawn ? 'w' : undefined}>{fmt(row.totalShown)}</td>
                  <td className={row.withdrawn ? 'w' : undefined}>{fmt(row.rounded)}</td>
                  <td style={{ fontWeight: 700 }}>{row.finalLetter}</td>
                  <td className="left">{row.suffix ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <footer className="mt-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-1 text-[11px] text-fg-muted">
        <p>{note ?? ''}</p>
        <p>Printed {formatDateLong(todayISO(env.timezone))}.</p>
      </footer>
    </article>
  );
}
