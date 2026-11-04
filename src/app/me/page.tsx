import { BookOpen } from 'lucide-react';
import { CourseCard } from '@/components/portal-view/course-card';
import { firstName, pluralize } from '@/components/portal-view/helpers';
import { loadStudentCourses } from '@/components/portal-view/student-courses';
import { EmptyState } from '@/components/ui/empty-state';
import { HeroCard } from '@/components/ui/hero-card';
import { requireStudent } from '@/lib/auth/guards';

export const metadata = { title: 'My courses' };

export default async function StudentHomePage() {
  const student = await requireStudent();
  const { current, past } = await loadStudentCourses(student.id);

  return (
    <div className="flex flex-col gap-8">
      <HeroCard
        title={`Hi ${firstName(student.name)}`}
        subtitle={
          current.length > 0
            ? `You are in ${current.length} ${pluralize(current.length, 'course')} right now.`
            : 'Your marks and attendance will show here.'
        }
      />

      <section aria-labelledby="your-courses" className="flex flex-col gap-4">
        <h2 id="your-courses" className="text-lg leading-7 font-semibold text-fg">
          Your courses
        </h2>
        {current.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {current.map((course) => (
              <CourseCard key={course.courseId} course={course} />
            ))}
          </div>
        ) : (
          <EmptyState icon={<BookOpen />} title="No courses yet" description="Your teacher will add you." />
        )}
      </section>

      {past.length > 0 ? (
        <section aria-labelledby="past-courses" className="flex flex-col gap-4">
          <h2 id="past-courses" className="text-lg leading-7 font-semibold text-fg">
            Past courses
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {past.map((course) => (
              <CourseCard key={course.courseId} course={course} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
