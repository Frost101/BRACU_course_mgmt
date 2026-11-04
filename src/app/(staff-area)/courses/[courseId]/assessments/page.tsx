import { AssessmentsView } from '@/components/assessments/assessments-view';
import type { ComponentCardData } from '@/components/assessments/types';
import { requireCourseAccess } from '@/lib/auth/guards';
import { loadCourseBundle } from '@/server/queries/course-bundle';

export const metadata = { title: 'Assessments' };

export default async function AssessmentsPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { courseId } = await params;
  const access = await requireCourseAccess(courseId, 'manage');
  const bundle = await loadCourseBundle(courseId);

  const active = new Set(
    bundle.students.filter((student) => student.status === 'active').map((student) => student.enrollmentId),
  );
  const markCount = new Map<string, number>();
  const activeMarkCount = new Map<string, number>();
  for (const mark of bundle.marks) {
    markCount.set(mark.itemId, (markCount.get(mark.itemId) ?? 0) + 1);
    if (active.has(mark.enrollmentId)) activeMarkCount.set(mark.itemId, (activeMarkCount.get(mark.itemId) ?? 0) + 1);
  }
  const bonusEntries = new Map<string, number>();
  for (const adjustment of bundle.adjustments) {
    if (adjustment.componentId)
      bonusEntries.set(adjustment.componentId, (bonusEntries.get(adjustment.componentId) ?? 0) + 1);
  }

  const components: ComponentCardData[] = bundle.components.map((component) => ({
    id: component.id,
    name: component.name,
    weight: component.weight,
    aggregation: component.aggregation,
    bestN: component.bestN,
    capAtWeight: component.capAtWeight,
    decimals: component.decimals,
    bonusEntryCount: bonusEntries.get(component.id) ?? 0,
    items: bundle.items
      .filter((item) => item.componentId === component.id)
      .map((item) => ({
        id: item.id,
        name: item.name,
        maxMarks: item.maxMarks,
        kind: item.kind,
        coTag: item.coTag,
        date: item.date,
        published: item.published,
        markCount: markCount.get(item.id) ?? 0,
        missingCount: item.kind === 'bonus' ? 0 : Math.max(active.size - (activeMarkCount.get(item.id) ?? 0), 0),
      })),
  }));

  return (
    <AssessmentsView
      courseId={courseId}
      components={components}
      activeStudentCount={active.size}
      readOnly={access.readOnly}
    />
  );
}
