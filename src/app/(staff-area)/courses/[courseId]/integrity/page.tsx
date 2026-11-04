import { IntegrityToolbar } from '@/components/integrity/case-dialogs';
import { CasesTable } from '@/components/integrity/cases-table';
import { buildCaseRows } from '@/components/integrity/rows';
import { PageHeader } from '@/components/ui/page-header';
import { requireCourseAccess } from '@/lib/auth/guards';
import { loadCourseBundle } from '@/server/queries/course-bundle';

export const metadata = { title: 'Academic integrity' };

export default async function IntegrityPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const access = await requireCourseAccess(courseId, 'manage');
  const canEdit = !access.readOnly;

  const bundle = await loadCourseBundle(courseId);
  const rows = buildCaseRows({
    students: bundle.students,
    items: bundle.items,
    components: bundle.components,
    cases: bundle.integrityCases,
    adjustments: bundle.adjustments,
  });
  const componentNames = new Map(bundle.components.map((component) => [component.id, component.name]));
  const items = bundle.items.map((item) => ({
    id: item.id,
    name: item.name,
    componentName: componentNames.get(item.componentId) ?? '',
  }));
  const components = bundle.components.map((component) => ({ id: component.id, name: component.name }));
  const activeStudents = bundle.students
    .filter((student) => student.status === 'active')
    .map((student) => ({ id: student.enrollmentId, code: student.studentCode, name: student.name }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Academic integrity"
        description="Similarity and AI reports. A penalty here takes points off the student's grade."
        actions={
          canEdit && activeStudents.length > 0 ? (
            <IntegrityToolbar courseId={courseId} students={activeStudents} items={items} components={components} />
          ) : null
        }
      />
      <CasesTable courseId={courseId} rows={rows} items={items} components={components} canEdit={canEdit} canAdd={canEdit && activeStudents.length > 0} />
    </div>
  );
}
