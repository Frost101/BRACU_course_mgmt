import { BookOpen, Plus } from 'lucide-react';
import Link from 'next/link';
import { CourseCard } from '@/components/courses/course-card';
import { PastCourses } from '@/components/courses/past-courses';
import { ButtonLink } from '@/components/ui/button-link';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { requireStaff } from '@/lib/auth/guards';
import { routes } from '@/lib/routes';
import { loadDashboard } from '@/server/queries/dashboard';

export const metadata = { title: 'Courses' };

export default async function DashboardPage() {
  const staff = await requireStaff();
  const isOwner = staff.role === 'owner';
  const { current, past, backupText, hasBackup } = await loadDashboard(staff);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Courses"
        description={isOwner ? undefined : 'The courses you can open.'}
        actions={
          isOwner ? (
            <>
              <ButtonLink variant="primary" href={routes.courseNew()}>
                <Plus aria-hidden="true" />
                New course
              </ButtonLink>
            </>
          ) : null
        }
      />

      {backupText !== null ? (
        <p className="-mt-3 text-sm text-fg-muted">
          {backupText}
          {' · '}
          <Link href={routes.settingsBackup()} className="font-medium text-primary-ink hover:underline">
            {hasBackup ? 'Backup settings' : 'Download one'}
          </Link>
        </p>
      ) : null}

      {current.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {current.map((course) => (
            <CourseCard key={course.id} course={course} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<BookOpen />}
          title={isOwner ? 'No courses yet. Create your first course.' : 'No courses assigned to you yet.'}
          description={isOwner ? undefined : 'The owner can give you access to a course in Settings.'}
          action={
            isOwner ? (
              <>
                <ButtonLink variant="primary" href={routes.courseNew()}>
                  <Plus aria-hidden="true" />
                  New course
                </ButtonLink>
              </>
            ) : undefined
          }
        />
      )}

      <PastCourses courses={past} />
    </div>
  );
}
