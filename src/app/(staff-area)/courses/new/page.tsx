import { desc } from 'drizzle-orm';
import { NewCourseWizard } from '@/components/courses/new-course-wizard';
import { currentSemesterParts } from '@/components/courses/course-stats';
import { PageHeader } from '@/components/ui/page-header';
import { requireOwner } from '@/lib/auth/guards';
import { todayISO } from '@/lib/dates';
import { getDb } from '@/lib/db';
import { courses } from '@/lib/db/schema';
import { getEnv } from '@/lib/env';

export const metadata = { title: 'New course' };

export default async function NewCoursePage() {
  const owner = await requireOwner();
  const rows = await getDb()
    .select({ id: courses.id, code: courses.code, section: courses.section, semester: courses.semester })
    .from(courses)
    .orderBy(desc(courses.createdAt));
  const { season, year } = currentSemesterParts(todayISO(getEnv().timezone));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="New course" description="Set up a course in three steps, then add your students." />
      <NewCourseWizard
        defaults={{ season, year, department: 'CSE', facultyName: owner.name }}
        sources={rows.map((row) => ({ id: row.id, label: `${row.code} section ${row.section}, ${row.semester}` }))}
      />
    </div>
  );
}
