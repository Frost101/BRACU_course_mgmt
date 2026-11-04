import { buildReportData, columnHeading, type ReportData } from '@/components/attendance/report';
import { requireCourseAccess } from '@/lib/auth/guards';
import { formatDateLong, todayISO } from '@/lib/dates';
import { getEnv } from '@/lib/env';
import { fmt, fmtPercent } from '@/lib/format';
import { computeBundle, loadCourseBundle } from '@/server/queries/course-bundle';

export const metadata = { title: 'Attendance report' };

// A4 landscape: the print layout is portrait by default, so this page widens the sheet and sets the page size.
const PAGE_CSS = `
@page { size: A4 landscape; margin: 10mm 10mm; }
.print-page { max-width: 277mm !important; }
.att-print { font-size: 11px; }
.att-print table { width: 100%; border-collapse: collapse; }
.att-print th, .att-print td { border: 1px solid var(--line-strong); padding: 1px 3px; text-align: center; }
.att-print th { background: var(--canvas-subtle); font-weight: 600; }
.att-print td.left, .att-print th.left { text-align: left; }
.att-print th.rot { height: 20mm; padding: 2px 0; font-size: 9px; font-weight: 500; }
.att-print th.rot span { display: inline-block; writing-mode: vertical-rl; transform: rotate(180deg); white-space: nowrap; }
.att-print thead { display: table-header-group; }
.att-print tr { break-inside: avoid; }
.att-print tr.low td { background: var(--danger-soft); }
.att-print td.zero { font-weight: 700; }
@media print {
  .att-print { font-size: 9px; }
  .att-print th, .att-print td { padding: 0.5px 2px; }
  .att-print th { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .att-print tr.low td { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;

function Table({ data }: { data: ReportData }) {
  return (
    <table>
      <thead>
        <tr>
          <th className="left">Sl</th>
          <th className="left">ID</th>
          <th className="left">Name</th>
          {data.columns.map((column) => (
            <th key={column.id} className="rot" title={columnHeading(column)}>
              <span>{columnHeading(column)}</span>
            </th>
          ))}
          <th>Total</th>
          <th>Attended</th>
          <th>%</th>
          <th className="left">Remark</th>
        </tr>
      </thead>
      <tbody>
        {data.rows.map((row) => (
          <tr key={row.sl} className={row.belowThreshold ? 'low' : undefined}>
            <td className="left">{row.sl}</td>
            <td className="left" style={{ fontFamily: 'var(--font-geist-mono, monospace)' }}>
              {row.studentCode}
            </td>
            <td className="left" style={{ whiteSpace: 'nowrap' }}>
              {row.name}
            </td>
            {row.cells.map((cell, index) => (
              <td key={data.columns[index]?.id ?? index} className={cell?.zeroCredit ? 'zero' : undefined}>
                {cell?.code ?? ''}
              </td>
            ))}
            <td>{row.total}</td>
            <td>{fmt(row.attended)}</td>
            <td style={{ fontWeight: 600 }}>{row.percent === null ? '' : fmtPercent(row.percent)}</td>
            <td className="left">{row.remark}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function PrintAttendancePage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  await requireCourseAccess(courseId, 'attendance');
  const bundle = await loadCourseBundle(courseId);
  const { attendance } = computeBundle(bundle, 'staff');
  const env = getEnv();
  const config = bundle.settings.attendance;
  const { course } = bundle;

  const data = buildReportData({
    institution: env.institutionName,
    course,
    students: bundle.students
      .filter((s) => s.status === 'active')
      .map((s) => ({ enrollmentId: s.enrollmentId, studentCode: s.studentCode, name: s.name })),
    sessions: bundle.sessions.filter((s) => s.counts).map((s) => ({ id: s.id, date: s.date, label: s.label })),
    heldSessionIds: attendance.heldSessionIds,
    records: bundle.attendance,
    summaries: attendance.students,
    config,
  });

  return (
    <article className="att-print">
      <style>{PAGE_CSS}</style>
      <header className="mb-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-line-strong pb-2">
        <div>
          <p className="text-xs font-semibold tracking-wide text-fg-muted uppercase">{env.institutionName}</p>
          <h1 className="text-xl leading-7 font-semibold text-fg">Attendance report</h1>
          <p className="text-sm text-fg">
            <span className="font-semibold">{course.code}</span> {course.title}
          </p>
        </div>
        <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 text-sm">
          <dt className="text-fg-muted">Section</dt>
          <dd className="font-medium text-fg">{course.section}</dd>
          <dt className="text-fg-muted">Semester</dt>
          <dd className="font-medium text-fg">{course.semester}</dd>
          {course.facultyName.trim() !== '' ? (
            <>
              <dt className="text-fg-muted">Faculty</dt>
              <dd className="font-medium text-fg">{course.facultyName}</dd>
            </>
          ) : null}
        </dl>
      </header>

      {data.columns.length === 0 ? (
        <p className="py-10 text-center text-sm text-fg-muted">No classes have been held yet.</p>
      ) : (
        <Table data={data} />
      )}

      <footer className="mt-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-1 text-[11px] text-fg-muted">
        <p>
          <span className="font-semibold text-fg">Codes:</span>{' '}
          {config.statuses.map((s) => `${s.code} ${s.label}`).join(', ')}. A blank cell means no record.
        </p>
        <p>
          {config.note.trim() !== '' ? `${config.note} ` : ''}
          Printed {formatDateLong(todayISO(env.timezone))}.
        </p>
      </footer>
    </article>
  );
}
