import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { ProgressBar } from '@/components/ui/progress-bar';
import { formatDateShort } from '@/lib/dates';
import { fmt, fmtSigned } from '@/lib/format';
import type { StudentView } from '@/server/queries/student-view';
import { ruleText } from './helpers';

type ViewComponent = StudentView['components'][number];
type ViewItem = ViewComponent['items'][number];

function ItemRow({ item, showCounted }: { item: ViewItem; showCounted: boolean }) {
  const entered = item.score !== null;
  return (
    <li className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm leading-5 font-medium break-words text-fg">{item.name}</p>
        {item.kind === 'bonus' || (showCounted && item.counted) || item.classAverage !== null ? (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {item.kind === 'bonus' ? <Badge tone="primary">Bonus</Badge> : null}
            {showCounted && item.counted ? <Badge tone="accent">Counted</Badge> : null}
            {item.classAverage !== null ? <Badge tone="neutral">Class average {fmt(item.classAverage)}</Badge> : null}
          </div>
        ) : null}
      </div>
      <div className="tnum shrink-0 text-right text-sm">
        {entered ? (
          <>
            <span className="text-base font-semibold text-fg">{fmt(item.score)}</span>
            <span className="text-fg-muted"> / {fmt(item.maxMarks)}</span>
          </>
        ) : (
          <span className="block max-w-40 text-[13px] leading-5 text-fg-muted">Not entered (counts as 0)</span>
        )}
      </div>
    </li>
  );
}

export function ComponentCard({ component }: { component: ViewComponent }) {
  const rule = ruleText(component);
  const showCounted = component.aggregation === 'best_n';
  return (
    <Card
      title={component.name}
      description={rule ?? undefined}
      actions={
        <p className="tnum text-sm text-fg-muted">
          <span className="text-lg font-semibold text-fg">{fmt(component.score)}</span> / {fmt(component.weight)}
        </p>
      }
    >
      <ProgressBar value={component.score} max={component.weight} tone="primary" label={`${component.name} score`} />
      <ul className="mt-2 divide-y divide-line">
        {component.items.map((item) => (
          <ItemRow key={item.id} item={item} showCounted={showCounted} />
        ))}
      </ul>
    </Card>
  );
}

function targetText(name: string, points: number, effect: number): string {
  if (name === 'Course total') return 'Added to the course total';
  return Math.abs(points - effect) < 0.005 ? `Counted in ${name}` : `${fmtSigned(points)} ${name} marks, counts as ${fmtSigned(effect)}`;
}

export function AdjustmentsCard({
  adjustments,
  bonus,
}: {
  adjustments: NonNullable<StudentView['adjustments']>;
  bonus?: StudentView['bonus'];
}) {
  const hasPenalty = adjustments.some((a) => a.points < 0);
  const effectOf = new Map((bonus?.targets ?? []).map((t) => [t.name, t]));
  return (
    <Card title={hasPenalty ? 'Bonus and penalties' : 'Bonus'}>
      <div className="grid gap-5 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] md:gap-6">
        {bonus ? (
          <div className="rounded-xl bg-accent-soft p-4">
            <p className="text-xs font-medium text-accent-ink">Total</p>
            <p className={`tnum mt-1 text-3xl leading-9 font-semibold ${bonus.effect < 0 ? 'text-danger' : 'text-accent-ink'}`}>
              {fmtSigned(bonus.effect)}
            </p>
            <p className="text-[13px] leading-5 text-fg-muted">on your course total</p>
            <ul className="mt-3 flex flex-col gap-1.5 border-t border-accent/20 pt-3">
              {bonus.targets.map((t) => (
                <li key={t.name} className="flex items-baseline justify-between gap-3 text-[13px] leading-5">
                  <span className="min-w-0 text-fg">{t.name}</span>
                  <span className="tnum shrink-0 font-semibold text-fg">{fmtSigned(t.effect)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <ul className="divide-y divide-line">
          {adjustments.map((a, index) => {
            const name = a.componentName ?? 'Course total';
            const target = effectOf.get(name);
            const single = adjustments.filter((x) => (x.componentName ?? 'Course total') === name).length === 1;
            return (
              <li key={index} className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm leading-5 font-medium break-words whitespace-pre-wrap text-fg">{a.reason || 'No reason given'}</p>
                  <p className="mt-0.5 text-[13px] leading-5 text-fg-muted">
                    {formatDateShort(a.date)} · {single && target ? targetText(name, a.points, target.effect) : targetText(name, 0, 0)}
                  </p>
                </div>
                <p className={`tnum shrink-0 text-base font-semibold ${a.points < 0 ? 'text-danger' : 'text-accent-ink'}`}>{fmtSigned(a.points)}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </Card>
  );
}
