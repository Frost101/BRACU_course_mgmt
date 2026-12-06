import { ClipboardList } from 'lucide-react';
import type { ReactNode } from 'react';
import { FormAlert } from '@/components/auth/form-alert';
import { EmptyState } from '@/components/ui/empty-state';
import { HeroCard } from '@/components/ui/hero-card';
import { fmt, fmtPercent } from '@/lib/format';
import type { StudentView } from '@/server/queries/student-view';
import { AttendanceCard } from './attendance-card';
import { AdjustmentsCard, ComponentCard } from './component-cards';
import { PredictorCard } from './predictor-card';

function Tile({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl bg-white/12 p-3.5 ring-1 ring-white/15">
      <p className="text-xs font-medium text-blue-100">{label}</p>
      <p className="tnum mt-1 text-2xl leading-8 font-semibold text-white">{value}</p>
      {hint ? <p className="mt-0.5 text-xs leading-4 text-blue-100">{hint}</p> : null}
    </div>
  );
}

/**
 * What a student sees for one course. Receives only StudentView data, so it is safe for the student
 * pages and the staff preview alike. The attendance card and the predictor are the only client parts.
 */
export function StudentCourseView({ view, headingAs = 'h1' }: { view: StudentView; headingAs?: 'h1' | 'h2' }) {
  const { course, flags } = view;
  const withComponents = view.components.filter((c) => c.items.length > 0);
  const percent = view.attendance?.summary.percent ?? null;
  const subtitle = [`Section ${course.section}`, course.semester, course.facultyName.trim() === '' ? '' : `Taught by ${course.facultyName.trim()}`].filter((part) => part !== '').join(' · ');
  const tileCount = (view.totals ? 1 : 0) + (view.attendance ? 1 : 0) + (view.grade ? 1 : 0);
  const showPredictor = view.predictor !== undefined && view.status === 'active';

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <HeroCard eyebrow={course.code} title={course.title} subtitle={subtitle} headingAs={headingAs}>
        {tileCount > 0 ? (
          <div className={`grid grid-cols-2 gap-3 ${tileCount === 3 ? 'sm:grid-cols-3' : 'sm:max-w-lg'}`}>
            {view.totals ? (
              <Tile
                label="Marks so far"
                value={fmt(view.totals.earned)}
                hint={`of ${fmt(view.totals.possibleSoFar)} possible so far`}
              />
            ) : null}
            {view.attendance ? (
              <Tile
                label="Attendance"
                value={percent === null ? '-' : fmtPercent(percent)}
                hint={view.attendance.summary.band?.label}
              />
            ) : null}
            {view.grade ? (
              <Tile label="Grade" value={view.grade.finalLetter} hint={`${fmt(view.grade.gradePoints)} grade points`} />
            ) : null}
          </div>
        ) : null}
        {course.announcement.trim() !== '' ? (
          <div className={`rounded-xl bg-white/10 px-4 py-3 ring-1 ring-white/15 ${tileCount > 0 ? 'mt-4' : ''}`}>
            <p className="text-xs font-semibold tracking-wide text-blue-100 uppercase">Announcement</p>
            <p className="mt-1 text-sm leading-6 break-words whitespace-pre-wrap text-white">{course.announcement}</p>
          </div>
        ) : null}
      </HeroCard>

      {view.status === 'withdrawn' ? <FormAlert tone="info">Your record shows you as withdrawn from this course.</FormAlert> : null}

      {view.attendance ? <AttendanceCard attendance={view.attendance} /> : null}

      {withComponents.length > 0 ? (
        <div className="grid items-start gap-5 lg:grid-cols-2 sm:gap-6">
          {withComponents.map((component) => (
            <ComponentCard key={component.id} component={component} />
          ))}
        </div>
      ) : (
        <EmptyState icon={<ClipboardList />} title="No marks yet" description="Marks appear here when your teacher publishes them." />
      )}

      {view.adjustments && view.adjustments.length > 0 ? <AdjustmentsCard adjustments={view.adjustments} bonus={view.bonus} /> : null}

      {showPredictor && view.predictor && flags.showPredictor ? (
        <PredictorCard
          predictor={view.predictor}
          components={view.components.map((c) => ({ id: c.id, name: c.name, weight: c.weight, possibleSoFar: c.possibleSoFar }))}
        />
      ) : null}
    </div>
  );
}
