import { FileSpreadsheet, Users } from 'lucide-react';
import { GradesExportMenu } from '@/components/grades/export-menu';
import { GradeSheetView } from '@/components/grades/grade-sheet-view';
import { buildGradeSheet, noBumpNote } from '@/components/grades/sheet';
import { ButtonLink } from '@/components/ui/button-link';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { requireCourseAccess } from '@/lib/auth/guards';
import { routes } from '@/lib/routes';
import { computeBundle, loadCourseBundle } from '@/server/queries/course-bundle';

export const metadata = { title: 'Grades' };

export default async function GradesPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const access = await requireCourseAccess(courseId, 'manage');

  const bundle = await loadCourseBundle(courseId);
  const { grades, attendance } = computeBundle(bundle, 'staff');
  const sheet = buildGradeSheet({
    students: bundle.students,
    components: bundle.components,
    grades,
    attendance,
  });

  const actions = (
    <>
      <ButtonLink href={routes.gradesSummary(courseId)} variant="secondary">
        Summary
      </ButtonLink>
      <GradesExportMenu courseId={courseId} />
    </>
  );

  if (bundle.students.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Grades" description="Totals, letters and class averages." actions={actions} />
        <EmptyState
          icon={<Users />}
          title="No students yet"
          description="Add the class list first. Grades appear here once students have marks."
          action={
            access.readOnly ? undefined : (
              <ButtonLink href={routes.studentsImport(courseId)} variant="primary">
                Import students
              </ButtonLink>
            )
          }
        />
      </div>
    );
  }

  if (bundle.components.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Grades" description="Totals, letters and class averages." actions={actions} />
        <EmptyState
          icon={<FileSpreadsheet />}
          title="No assessments yet"
          description="Add components such as quizzes and exams, then enter marks. Grades are worked out from them."
          action={
            access.readOnly ? undefined : (
              <ButtonLink href={routes.assessments(courseId)} variant="primary">
                Go to Assessments
              </ButtonLink>
            )
          }
        />
      </div>
    );
  }

  const active = sheet.footer.activeCount;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Grades"
        description={`${active} active ${active === 1 ? 'student' : 'students'}. Scores include bonus and penalties.`}
        actions={actions}
      />
      <GradeSheetView
        courseId={courseId}
        columns={sheet.columns}
        rows={sheet.rows}
        footer={sheet.footer}
        note={noBumpNote(bundle.settings.grading)}
        readOnly={access.readOnly}
      />
    </div>
  );
}
