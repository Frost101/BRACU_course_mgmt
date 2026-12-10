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

function pointsNote(points: number): string | null {
  if (Math.abs(points) < 0.005) return null;
  return points > 0 ? `with ${fmtSigned(points)} bonus` : `with ${fmt(points)} penalty`;
}

function Figure({ label, value, max, note }: { label?: string; value: number; max: number; note: string | null }) {
  return (
    <div className="text-right">
      {label ? <p className="text-xs leading-4 font-medium text-fg-muted">{label}</p> : null}
      <p className="tnum text-sm text-fg-muted">
        <span className="text-lg font-semibold text-fg">{fmt(value)}</span> / {fmt(max)}
      </p>
      {note ? <p className="text-xs leading-4 text-fg-muted">{note}</p> : null}
    </div>
  );
}

/** Marks out of what the component is out of, next to the weighted score. One figure when the two are the same. */
function ComponentScore({ component }: { component: ViewComponent }) {
  const { raw } = component;
  const note = raw ? pointsNote(raw.points) : null;
  if (raw === null || Math.abs(raw.outOf - component.weight) < 0.005) {
    return <Figure value={component.score} max={component.weight} note={note} />;
  }
  return (
    <div className="flex items-start gap-5">
      <Figure label="Marks" value={raw.earned} max={raw.outOf} note={note} />
      <Figure label="Weighted" value={component.score} max={component.weight} note={null} />
    </div>
  );
}

export function ComponentCard({ component }: { component: ViewComponent }) {
  const rule = ruleText(component);
  const showCounted = component.aggregation === 'best_n';
  return (
    <Card title={component.name} description={rule ?? undefined} actions={<ComponentScore component={component} />}>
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
      <div className="grid gap-5 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] md:gap-6">
        {bonus ? (
          <div className="rounded-xl bg-accent-soft p-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="text-xs font-medium text-accent-ink">Earned</p>
                <p className={`tnum mt-1 text-3xl leading-9 font-semibold ${bonus.points < 0 ? 'text-danger' : 'text-accent-ink'}`}>
                  {fmtSigned(bonus.points)}
                </p>
                <p className="text-[13px] leading-5 text-fg-muted">bonus marks</p>
              </div>
              <div>
                <p className="text-xs font-medium text-accent-ink">Course total</p>
                <p className={`tnum mt-1 text-3xl leading-9 font-semibold ${bonus.effect < 0 ? 'text-danger' : 'text-accent-ink'}`}>
                  {fmtSigned(bonus.effect)}
                </p>
                <p className="text-[13px] leading-5 text-fg-muted">after weighting</p>
              </div>
            </div>
            <table className="mt-3 w-full border-t border-accent/20 text-[13px] leading-5">
              <thead>
                <tr className="text-fg-muted">
                  <th className="pt-3 pb-1 text-left font-medium">Counted in</th>
                  <th className="pt-3 pb-1 text-right font-medium">Earned</th>
                  <th className="pt-3 pb-1 text-right font-medium">Course total</th>
                </tr>
              </thead>
              <tbody>
                {bonus.targets.map((t) => (
                  <tr key={t.name}>
                    <td className="py-0.5 pr-2 text-fg">{t.name}</td>
                    <td className="tnum py-0.5 text-right text-fg">{fmtSigned(t.points)}</td>
                    <td className="tnum py-0.5 text-right font-semibold text-fg">{fmtSigned(t.effect)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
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
