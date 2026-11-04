import { attendanceStatusUsage, courseDataCounts } from '@/components/settings/course-counts';
import { AttendanceCard } from '@/components/settings/attendance-card';
import { CourseInfoCard } from '@/components/settings/course-info-card';
import { DangerZoneCard } from '@/components/settings/danger-zone-card';
import { GradingCard } from '@/components/settings/grading-card';
import { PageHeader } from '@/components/ui/page-header';
import { requireCourseAccess } from '@/lib/auth/guards';
import { DEFAULT_COURSE_SETTINGS } from '@/lib/settings/course-settings';
import { splitSemester } from '@/lib/validation/settings';

export const metadata = { title: 'Course settings' };

export default async function CourseSettingsPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const access = await requireCourseAccess(courseId, 'manage');
  const { course, settings, readOnly } = access;

  const [usage, counts] = await Promise.all([attendanceStatusUsage(courseId), courseDataCounts(courseId)]);
  const { season, year } = splitSemester(course.semester, String(new Date().getFullYear()));

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <PageHeader title="Settings" description="Course details, attendance rules and grading." />
      <CourseInfoCard
        courseId={courseId}
        disabled={readOnly}
        initial={{
          code: course.code,
          title: course.title,
          section: course.section,
          season,
          year,
          department: course.department,
          facultyName: course.facultyName,
        }}
      />
      <AttendanceCard
        courseId={courseId}
        initial={settings.attendance}
        usage={usage}
        disabled={readOnly}
        newColors={DEFAULT_COURSE_SETTINGS.attendance.statuses.map((status) => status.color)}
      />
      <GradingCard courseId={courseId} initial={settings.grading} disabled={readOnly} />
      <DangerZoneCard
        courseId={courseId}
        code={course.code}
        section={course.section}
        archived={course.archived}
        counts={{ students: counts.students, marks: counts.marks, attendance: counts.attendance }}
      />
    </div>
  );
}
