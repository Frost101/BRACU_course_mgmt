'use client';

import { useState } from 'react';
import { FormAlert } from '@/components/auth/form-alert';
import { Badge } from '@/components/ui/badge';
import { BandBadge } from '@/components/ui/band-badge';
import { Card } from '@/components/ui/card';
import { cn } from '@/components/ui/cn';
import { ProgressRing } from '@/components/ui/progress-ring';
import { StatusChip } from '@/components/ui/status-chip';
import { fmt, fmtPercent } from '@/lib/format';
import type { StudentView } from '@/server/queries/student-view';
import { bandTone, belowThresholdText, bubbleFor, canStillMissText, pluralize, type Bubble } from './helpers';

type ViewAttendance = NonNullable<StudentView['attendance']>;

function Dot({ bubble, selected, onSelect }: { bubble: Bubble; selected: boolean; onSelect: () => void }) {
  const style = bubble.kind === 'marked' && bubble.color !== null ? { backgroundColor: bubble.color } : undefined;
  return (
    <li>
      <button
        type="button"
        title={bubble.title}
        aria-label={bubble.title}
        aria-pressed={selected}
        onClick={onSelect}
        style={style}
        className={cn(
          'block size-6 rounded-full transition-shadow duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface focus-visible:outline-none',
          bubble.kind === 'marked' && bubble.color === null && 'bg-fg-muted',
          bubble.kind === 'unmarked' && 'border-2 border-danger bg-transparent',
          bubble.kind === 'upcoming' && 'border border-dashed border-line-strong bg-transparent',
          selected && 'ring-2 ring-ring ring-offset-2 ring-offset-surface',
        )}
      />
    </li>
  );
}

function LegendDot({ className, children }: { className: string; children: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className={cn('size-3 rounded-full', className)} />
      {children}
    </span>
  );
}

export function AttendanceCard({ attendance }: { attendance: ViewAttendance }) {
  const [selected, setSelected] = useState<number | null>(null);
  const { summary, statuses, sessions, threshold, note } = attendance;
  const bubbles = sessions.map((session) => bubbleFor(session, statuses));
  const missLine = canStillMissText(summary.canStillMiss, threshold);
  const used = statuses.filter((s) => (summary.countsByStatus[s.key] ?? 0) > 0);
  const percent = summary.percent;
  const tone = summary.band ? bandTone(summary.band.tone) : 'primary';
  const selectedTitle = selected === null ? null : (bubbles[selected]?.title ?? null);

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

        {used.length > 0 || summary.unmarked > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            {used.map((s) => (
              <StatusChip key={s.key} code={String(summary.countsByStatus[s.key] ?? 0)} label={s.label} color={s.color} size="md" />
            ))}
            {summary.unmarked > 0 ? <Badge tone="neutral">{summary.unmarked} not marked, counted as absent</Badge> : null}
          </div>
        ) : null}

        {bubbles.length > 0 ? (
          <div>
            <ul aria-label="Classes" className="flex flex-wrap gap-2">
              {bubbles.map((bubble, index) => (
                <Dot
                  key={`${sessions[index]?.date ?? ''}-${index}`}
                  bubble={bubble}
                  selected={selected === index}
                  onSelect={() => setSelected((current) => (current === index ? null : index))}
                />
              ))}
            </ul>
            <p aria-live="polite" className="mt-3 min-h-5 text-[13px] leading-5 text-fg">
              {selectedTitle ?? <span className="text-fg-muted">Select a dot to see the class and your status.</span>}
            </p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
              <LegendDot className="bg-fg-muted">Marked</LegendDot>
              <LegendDot className="border-2 border-danger">Not marked, counts as absent</LegendDot>
              <LegendDot className="border border-dashed border-line-strong">Upcoming</LegendDot>
            </div>
          </div>
        ) : null}

        {note && !summary.belowThreshold ? <p className="text-[13px] leading-5 text-fg-muted whitespace-pre-wrap">{note}</p> : null}
      </div>
    </Card>
  );
}
