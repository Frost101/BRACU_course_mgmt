import { AdjustmentToolbar } from '@/components/adjustments/adjustment-dialogs';
import { AdjustmentsTable } from '@/components/adjustments/adjustments-table';
import { buildAdjustmentRows, buildStudentBonusRows } from '@/components/adjustments/rows';
import { PageHeader } from '@/components/ui/page-header';
import { requireCourseAccess } from '@/lib/auth/guards';
import { todayISO } from '@/lib/dates';
import { getEnv } from '@/lib/env';
import { loadCourseBundle } from '@/server/queries/course-bundle';

export const metadata = { title: 'Bonus and penalties' };

export default async function AdjustmentsPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const access = await requireCourseAccess(courseId, 'manage');
  const canEdit = !access.readOnly;

  const bundle = await loadCourseBundle(courseId);
  const rowsInput = {
    students: bundle.students,
    components: bundle.components,
    items: bundle.items,
    marks: bundle.marks,
    adjustments: bundle.adjustments,
  };
  const rows = buildAdjustmentRows(rowsInput);
  const today = todayISO(getEnv().timezone);
  const components = bundle.components.map((component) => ({ id: component.id, name: component.name }));
  const activeStudents = bundle.students
    .filter((student) => student.status === 'active')
    .map((student) => ({ id: student.enrollmentId, code: student.studentCode, name: student.name }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Bonus and penalties"
        description="Points added to or taken from a component or the course total. Students see the entries you show them."
        actions={
          canEdit && activeStudents.length > 0 ? (
            <AdjustmentToolbar courseId={courseId} students={activeStudents} components={components} today={today} />
          ) : null
        }
      />
      <AdjustmentsTable courseId={courseId} rows={rows} students={buildStudentBonusRows(rowsInput)} components={components} canEdit={canEdit} canAdd={canEdit && activeStudents.length > 0} />
    </div>
  );
}
