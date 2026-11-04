import { ArrowLeft, Printer, Users } from 'lucide-react';
import { buildSummary, letterTone } from '@/components/grades/sheet';
import { BarChart } from '@/components/ui/bar-chart';
import { buttonClasses } from '@/components/ui/button-styles';
import { ButtonLink } from '@/components/ui/button-link';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { GradeBadge } from '@/components/ui/grade-badge';
import { PageHeader } from '@/components/ui/page-header';
import { Stat } from '@/components/ui/stat';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { requireCourseAccess } from '@/lib/auth/guards';
import { fmt } from '@/lib/format';
import { routes } from '@/lib/routes';
import { computeBundle, loadCourseBundle } from '@/server/queries/course-bundle';

export const metadata = { title: 'Grade summary' };

export default async function GradeSummaryPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  await requireCourseAccess(courseId, 'manage');

  const bundle = await loadCourseBundle(courseId);
  const { grades } = computeBundle(bundle, 'staff');
  const summary = buildSummary(grades);
  const activeCount = grades.totalStats.count;

  const actions = (
    <>
      <ButtonLink href={routes.grades(courseId)} variant="secondary">
        <ArrowLeft aria-hidden="true" />
        Grades
      </ButtonLink>
      <a href={routes.printSummary(courseId)} target="_blank" rel="noopener noreferrer" className={buttonClasses('secondary', 'md')}>
        <Printer aria-hidden="true" />
        Print summary
      </a>
    </>
  );

  if (bundle.students.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Grade summary" actions={actions} />
        <EmptyState
          icon={<Users />}
          title="No students yet"
          description="The summary counts each grade once the class list and marks are in."
        />
      </div>
    );
  }

  const activeHint = `${activeCount} active`;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Grade summary" description="How many students got each grade." actions={actions} />

      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        <Stat label="Class average" value={fmt(summary.average) || '-'} hint={activeHint} tone="primary" />
        <Stat label="Highest total" value={fmt(summary.highest) || '-'} hint={activeHint} tone="accent" />
        <Stat label="Lowest total" value={fmt(summary.lowest) || '-'} hint={activeHint} />
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Card title="Distribution" description="Percent is of students who have a letter grade." padding="none">
          <Table>
            <THead>
              <TR>
                <TH>Grade</TH>
                <TH className="text-right">Students</TH>
                <TH className="text-right">% of graded</TH>
              </TR>
            </THead>
            <TBody>
              {summary.letters.map((row) => (
                <TR key={row.label}>
                  <TD>
                    <GradeBadge letter={row.label} />
                  </TD>
                  <TD className="tnum text-right">{row.count}</TD>
                  <TD className="tnum text-right text-fg-muted">{row.percent === null ? '-' : `${fmt(row.percent, 1)}%`}</TD>
                </TR>
              ))}
              {summary.special.map((row) => (
                <TR key={row.label}>
                  <TD>
                    <GradeBadge letter={row.label} />
                  </TD>
                  <TD className="tnum text-right">{row.count}</TD>
                  <TD />
                </TR>
              ))}
              <TR className="[&>td]:bg-canvas-subtle [&>td]:font-semibold">
                <TD>Total</TD>
                <TD className="tnum text-right">{summary.total}</TD>
                <TD />
              </TR>
            </TBody>
          </Table>
        </Card>

        <Card title="Students per grade" description="P, I and W are not shown.">
          <BarChart
            label="Students per grade"
            height={260}
            data={summary.letters.map((row) => ({ label: row.label, value: row.count, tone: letterTone(row.label) }))}
          />
        </Card>
      </div>
    </div>
  );
}
