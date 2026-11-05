import { FormAlert } from '@/components/auth/form-alert';
import { BandBadge } from '@/components/ui/band-badge';
import { Card } from '@/components/ui/card';
import { ProgressRing } from '@/components/ui/progress-ring';
import { fmt, fmtPercent } from '@/lib/format';
import type { StudentView } from '@/server/queries/student-view';
import { ClassByClass } from './class-by-class';
import { bandTone, belowThresholdText, canStillMissText, pluralize } from './helpers';

type ViewAttendance = NonNullable<StudentView['attendance']>;

export function AttendanceCard({ attendance }: { attendance: ViewAttendance }) {
  const { summary, statuses, sessions, threshold, note, today } = attendance;
  const missLine = canStillMissText(summary.canStillMiss, threshold);
  const percent = summary.percent;
  const tone = summary.band ? bandTone(summary.band.tone) : 'primary';

  return (
    <Card title="Attendance" description={sessions.length > 0 ? `${summary.heldCount} of ${sessions.length} classes held so far.` : undefined}>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <ProgressRing value={percent ?? 0} size={104} stroke={9} tone={tone} label="Attendance">
            <span className="text-xl">{percent === null ? '-' : fmtPercent(percent)}</span>
          </ProgressRing>
          <div className="min-w-0 flex-1 basis-56">
            {summary.band ? <BandBadge tone={summary.band.tone} label={summary.band.label} /> : null}
            <p className="tnum mt-2 text-sm text-fg">
              {percent === null
                ? 'No classes have been counted yet.'
                : `${fmt(summary.credit)} of ${summary.denominator} ${pluralize(summary.denominator, 'class', 'classes')} attended.`}
            </p>
            {missLine ? <p className="mt-1 text-sm leading-6 text-fg-muted">{missLine}</p> : null}
          </div>
        </div>

        {summary.belowThreshold ? <FormAlert tone="warning">{belowThresholdText(threshold)}</FormAlert> : null}

        <ClassByClass sessions={sessions} statuses={statuses} today={today} />

        {note && !summary.belowThreshold ? <p className="text-[13px] leading-5 text-fg-muted whitespace-pre-wrap">{note}</p> : null}
      </div>
    </Card>
  );
}
