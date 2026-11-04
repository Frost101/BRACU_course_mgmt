import { FileSpreadsheet } from 'lucide-react';
import { notFound } from 'next/navigation';
import { MarksWorkspace } from '@/components/marks/marks-workspace';
import type { AttendanceBands, GridStudent } from '@/components/marks/types';
import { ButtonLink } from '@/components/ui/button-link';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { requireCourseAccess } from '@/lib/auth/guards';
import { bandFor } from '@/lib/attendance';
import { routes } from '@/lib/routes';
import { computeBundle, loadCourseBundle } from '@/server/queries/course-bundle';

export const metadata = { title: 'Marks' };

export default async function MarksPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { courseId } = await params;
  const access = await requireCourseAccess(courseId, 'marks');
  const query = await searchParams;
  const bundle = await loadCourseBundle(courseId);
  const canManage = access.caps.includes('manage');

  if (bundle.components.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Marks" />
        <EmptyState
          icon={<FileSpreadsheet />}
          title="No assessments yet"
          description={
            canManage
              ? 'Add a component and its items on the Assessments page, then enter marks here.'
              : 'Ask the course owner to set up the assessments.'
          }
          action={
            canManage && !access.readOnly ? (
              <ButtonLink href={routes.assessments(courseId)} variant="primary">
                Go to Assessments
              </ButtonLink>
            ) : undefined
          }
        />
      </div>
    );
  }

  const requested = typeof query.component === 'string' && query.component !== '' ? query.component : null;
  const component =
    requested === null ? bundle.components[0] : bundle.components.find((entry) => entry.id === requested);
  if (!component) notFound();

  const items = bundle.items.filter((item) => item.componentId === component.id);
  const itemIds = new Set(items.map((item) => item.id));
  const people = bundle.students.map<GridStudent>((student) => ({
    enrollmentId: student.enrollmentId,
    studentCode: student.studentCode,
    name: student.name,
    serial: student.serial,
    withdrawn: student.status === 'withdrawn',
  }));
  // Active students first in serial order, withdrawn students at the bottom.
  const students = [
    ...people.filter((student) => !student.withdrawn),
    ...people.filter((student) => student.withdrawn),
  ];

  let attendance: AttendanceBands | null = null;
  if (!access.readOnly && items.some((item) => item.kind === 'bonus')) {
    const computed = computeBundle(bundle, 'staff').attendance;
    const bands = bundle.settings.attendance.bands;
    const bandOf: Record<string, number | null> = {};
    for (const student of bundle.students) {
      if (student.status !== 'active') continue;
      const percent = computed.students[student.enrollmentId]?.percent ?? null;
      const band = percent === null ? null : bandFor(percent, bands);
      bandOf[student.enrollmentId] = band ? bands.indexOf(band) : null;
    }
    attendance = { bands: bands.map((band) => ({ label: band.label, min: band.min })), bandOf };
  }

  return (
    <MarksWorkspace
      key={component.id}
      courseId={courseId}
      components={bundle.components.map((entry) => ({ id: entry.id, name: entry.name }))}
      component={{
        id: component.id,
        name: component.name,
        weight: component.weight,
        aggregation: component.aggregation,
        bestN: component.bestN,
        capAtWeight: component.capAtWeight,
        decimals: component.decimals,
      }}
      items={items.map((item) => ({
        id: item.id,
        name: item.name,
        maxMarks: item.maxMarks,
        kind: item.kind,
        published: item.published,
      }))}
      students={students}
      marks={bundle.marks.filter((mark) => itemIds.has(mark.itemId))}
      adjustments={bundle.adjustments
        .filter((adjustment) => adjustment.componentId === component.id)
        .map((adjustment) => ({
          id: adjustment.id,
          enrollmentId: adjustment.enrollmentId,
          componentId: adjustment.componentId,
          points: adjustment.points,
          visibleToStudent: adjustment.visibleToStudent,
        }))}
      canManage={canManage}
      readOnly={access.readOnly}
      attendance={attendance}
    />
  );
}
