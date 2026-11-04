import { PrintHeader } from '@/components/grades/print-header';
import { buildSummary } from '@/components/grades/sheet';
import { requireCourseAccess } from '@/lib/auth/guards';
import { formatDateLong, todayISO } from '@/lib/dates';
import { getEnv } from '@/lib/env';
import { fmt } from '@/lib/format';
import { computeBundle, loadCourseBundle } from '@/server/queries/course-bundle';

export const metadata = { title: 'Summary of results' };

const PAGE_CSS = `
.summary-print { font-size: 13px; }
.summary-print table { width: 100%; max-width: 120mm; border-collapse: collapse; }
.summary-print th, .summary-print td { border: 1px solid var(--line-strong); padding: 3px 8px; text-align: right; }
.summary-print th { background: var(--canvas-subtle); font-weight: 600; }
.summary-print td.left, .summary-print th.left { text-align: left; }
.summary-print tr { break-inside: avoid; }
.summary-print tr.total td { font-weight: 700; }
@media print {
  .summary-print th { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;

export default async function PrintSummaryPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  await requireCourseAccess(courseId, 'manage');
  const bundle = await loadCourseBundle(courseId);
  const { grades } = computeBundle(bundle, 'staff');
  const env = getEnv();
  const summary = buildSummary(grades);

  return (
    <article className="summary-print">
      <style>{PAGE_CSS}</style>
      <PrintHeader institution={env.institutionName} title="Summary of Results" course={bundle.course} />

      <table>
        <thead>
          <tr>
            <th className="left">Grade</th>
            <th>Students</th>
            <th>% of graded</th>
          </tr>
        </thead>
        <tbody>
          {summary.letters.map((row) => (
            <tr key={row.label}>
              <td className="left">{row.label}</td>
              <td>{row.count}</td>
              <td>{row.percent === null ? '' : `${fmt(row.percent, 1)}%`}</td>
            </tr>
          ))}
          {summary.special.map((row) => (
            <tr key={row.label}>
              <td className="left">{row.label}</td>
              <td>{row.count}</td>
              <td />
            </tr>
          ))}
          <tr className="total">
            <td className="left">Total</td>
            <td>{summary.total}</td>
            <td />
          </tr>
        </tbody>
      </table>

      <div className="mt-20 flex items-end justify-between gap-6 text-sm">
        <div className="w-64 border-t border-fg pt-1 text-fg">Examiner&apos;s signature</div>
        <p className="text-[11px] text-fg-muted">Printed {formatDateLong(todayISO(env.timezone))}.</p>
      </div>
    </article>
  );
}
