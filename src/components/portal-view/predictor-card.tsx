'use client';

import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { GradeBadge } from '@/components/ui/grade-badge';
import { fmt } from '@/lib/format';
import { floor2, predict, requiredForGrades, type PredictInput } from '@/lib/grading';
import type { StudentPredictor } from '@/server/queries/student-view';
import { predictorComponentIds, remainingMarks, whatYouNeed } from './helpers';

export type PredictorComponent = { id: string; name: string; weight: number; possibleSoFar: number };

const FALLBACK_PERCENT = 70;

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function PredictorCard({ predictor, components }: { predictor: StudentPredictor; components: PredictorComponent[] }) {
  const sliderIds = useMemo(() => predictorComponentIds(predictor), [predictor]);
  const sliders = components.filter((c) => sliderIds.includes(c.id));

  const input: PredictInput = useMemo(
    () => ({
      enrollment: predictor.enrollment,
      components: predictor.components,
      items: predictor.items,
      marks: predictor.marks,
      adjustments: predictor.adjustments,
      grading: predictor.grading,
    }),
    [predictor],
  );

  const initial = useMemo(() => {
    const start: Record<string, number> = {};
    for (const id of sliderIds) {
      const fromDefaults = predictor.defaults[id];
      start[id] = clampPercent(fromDefaults === undefined ? FALLBACK_PERCENT : fromDefaults * 100);
    }
    return start;
  }, [predictor, sliderIds]);

  const [values, setValues] = useState<Record<string, number>>(initial);

  const result = useMemo(() => {
    const pcts: Record<string, number> = { ...predictor.defaults };
    for (const [id, percent] of Object.entries(values)) pcts[id] = percent / 100;
    return predict({ ...input, pcts });
  }, [input, predictor.defaults, values]);

  const required = useMemo(() => requiredForGrades(input), [input]);
  const need = whatYouNeed(required, result.rounded);
  const changed = sliderIds.some((id) => values[id] !== initial[id]);

  return (
    <Card
      title="What if"
      description="Move a slider to guess how you will do on the work still to come. Each slider starts at your score so far."
      actions={
        changed ? (
          <Button size="sm" variant="ghost" onClick={() => setValues(initial)}>
            Reset
          </Button>
        ) : undefined
      }
    >
      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="rounded-xl bg-primary-soft p-4 lg:col-start-2 lg:row-start-1">
          <p className="text-xs font-semibold tracking-wide text-primary-ink uppercase">Predicted result</p>
          <div className="mt-2 flex items-center gap-3">
            <span className="tnum text-3xl leading-9 font-semibold text-fg">{fmt(floor2(result.total))}</span>
            <GradeBadge letter={result.letter} className="px-3 py-1 text-lg!" />
          </div>
          <p className="mt-1 text-[13px] leading-5 text-fg-muted">Total out of 100, with the grade it gives.</p>
        </div>

        <div className="lg:col-start-1 lg:row-span-2 lg:row-start-1">
          {sliders.length === 0 ? (
            <p className="text-sm leading-6 text-fg-muted">All of your marks are in, so there is nothing left to guess.</p>
          ) : (
            <ul className="flex flex-col gap-5">
              {sliders.map((component) => {
                const percent = values[component.id] ?? FALLBACK_PERCENT;
                const remaining = remainingMarks(component);
                const inputId = `what-if-${component.id}`;
                return (
                  <li key={component.id}>
                    <div className="flex items-baseline justify-between gap-3">
                      <label htmlFor={inputId} className="text-sm font-medium text-fg">
                        {component.name}
                      </label>
                      <span className="tnum text-sm font-semibold text-primary-ink">{percent}%</span>
                    </div>
                    <input
                      id={inputId}
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={percent}
                      onChange={(event) => {
                        const next = clampPercent(Number(event.target.value));
                        setValues((current) => ({ ...current, [component.id]: next }));
                      }}
                      className="mt-1 h-6 w-full cursor-pointer accent-primary"
                    />
                    <p className="tnum text-[13px] leading-5 text-fg-muted">
                      {remaining > 0
                        ? `About ${fmt((remaining * percent) / 100)} of the ${fmt(remaining)} marks still to come.`
                        : 'Work still to come can replace a lower score.'}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="lg:col-start-2">
          <h3 className="text-sm font-semibold text-fg">What you need</h3>
          {need.secured !== null ? (
            <p className="mt-1 text-[13px] leading-5 text-fg-muted">You have already secured {need.secured}.</p>
          ) : null}
          {need.rows.length > 0 ? (
            <ul className="mt-3 flex flex-col gap-2">
              {need.rows.map((row) => (
                <li key={row.letter} className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2">
                  <GradeBadge letter={row.letter} />
                  {row.status === 'reachable' && row.neededPercent !== null ? (
                    <span className="tnum text-right text-sm text-fg">{fmt(row.neededPercent, 1)}% on the remaining work</span>
                  ) : (
                    <span className="text-right text-sm text-fg-muted">Out of reach</span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm leading-6 text-fg-muted">Nothing higher is within reach with the work that is left.</p>
          )}
        </div>
      </div>
      <p className="mt-5 border-t border-line pt-4 text-[13px] leading-5 text-fg-muted">
        {"This is an estimate. Your teacher's grade sheet is final."}
      </p>
    </Card>
  );
}
