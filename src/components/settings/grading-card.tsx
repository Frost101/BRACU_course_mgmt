'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { FormAlert } from '@/components/auth/form-alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useAction } from '@/components/ui/use-action';
import { fmt } from '@/lib/format';
import { applyTotalRounding, letterFor } from '@/lib/grading';
import type { GradingSettings } from '@/lib/settings/course-settings';
import { parseDecimal, parseNumberList } from '@/lib/validation/settings';
import { saveGradingSettings } from '@/server/actions/course-settings';

type RowDraft = { id: number; letter: string; min: string; points: string };

const EXAMPLE_TOTALS = [96.6, 89.5];
const MAX_ROWS = 30;

function sortRows(rows: RowDraft[]): RowDraft[] {
  return [...rows].sort((a, b) => {
    const left = parseDecimal(a.min);
    const right = parseDecimal(b.min);
    if (left === null || right === null) return 0;
    return right - left;
  });
}

export function GradingCard({ courseId, initial, disabled }: { courseId: string; initial: GradingSettings; disabled: boolean }) {
  const nextId = useRef(initial.scale.length);
  const [rows, setRows] = useState<RowDraft[]>(() =>
    initial.scale.map((row, index) => ({ id: index, letter: row.letter, min: String(row.min), points: String(row.points) })),
  );
  const [roundTotal, setRoundTotal] = useState(initial.roundTotal);
  const [noBump, setNoBump] = useState(initial.noBumpThresholds.join(', '));
  const [capTotal, setCapTotal] = useState(initial.capTotal);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const save = useAction(saveGradingSettings, { successMessage: 'Grading saved.' });
  const errors = { ...save.fieldErrors, ...localErrors };

  function patch(id: number, change: Partial<RowDraft>) {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...change } : row)));
  }

  function parsedScale(): GradingSettings['scale'] | null {
    const out: GradingSettings['scale'] = [];
    for (const row of rows) {
      const min = parseDecimal(row.min);
      const points = parseDecimal(row.points);
      if (min === null || points === null) return null;
      out.push({ letter: row.letter.trim(), min, points });
    }
    return out;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const problems: Record<string, string> = {};
    const scale = rows.map((row, index) => {
      const min = parseDecimal(row.min);
      const points = parseDecimal(row.points);
      if (min === null) problems[`scale.${index}.min`] = 'Enter a number from 0 to 100.';
      if (points === null) problems[`scale.${index}.points`] = 'Enter a number from 0 to 10.';
      return { letter: row.letter.trim(), min: min ?? 0, points: points ?? 0 };
    });
    const thresholds = parseNumberList(noBump);
    if (thresholds === null) problems.noBumpThresholds = 'Enter numbers separated by commas.';
    setLocalErrors(problems);
    if (Object.keys(problems).length > 0 || thresholds === null) return;
    void save.run({ courseId, grading: { scale, roundTotal, noBumpThresholds: thresholds, capTotal } });
  }

  const scale = parsedScale();
  const thresholds = parseNumberList(noBump);
  let example: string | null = null;
  if (scale !== null && thresholds !== null && scale.length > 0) {
    const sorted = [...scale].sort((a, b) => b.min - a.min);
    const config = { scale: sorted, roundTotal, noBumpThresholds: thresholds, capTotal };
    example = EXAMPLE_TOTALS.map((total) => `${fmt(total)} gives ${letterFor(applyTotalRounding(total, config), sorted)}`).join(', ');
  }
  const topError = save.error !== null && Object.keys(save.fieldErrors).length === 0 ? save.error : null;
  const hasErrors = Object.keys(errors).length > 0;

  return (
    <Card title="Grading" description="The letter scale and how a total becomes a grade.">
      <form onSubmit={submit} className="flex flex-col gap-6">
        <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-6">
          <section aria-labelledby="grade-scale" className="flex flex-col gap-3">
            <h3 id="grade-scale" className="text-sm font-semibold text-fg">
              Scale
            </h3>
            <ul className="flex flex-col gap-3">
              {rows.map((row, index) => (
                <li key={row.id} className="flex items-end gap-2 sm:gap-3">
                  <Field label="Letter" error={errors[`scale.${index}.letter`]} className="w-16 sm:w-20">
                    <Input value={row.letter} onChange={(event) => patch(row.id, { letter: event.target.value })} maxLength={4} autoComplete="off" />
                  </Field>
                  <Field label="Minimum" error={errors[`scale.${index}.min`]} className="w-20 sm:w-28">
                    <Input
                      value={row.min}
                      onChange={(event) => patch(row.id, { min: event.target.value })}
                      onBlur={() => setRows(sortRows)}
                      inputMode="decimal"
                      autoComplete="off"
                      className="tnum"
                    />
                  </Field>
                  <Field label="Grade points" error={errors[`scale.${index}.points`]} className="w-24 sm:w-28">
                    <Input value={row.points} onChange={(event) => patch(row.id, { points: event.target.value })} inputMode="decimal" autoComplete="off" className="tnum" />
                  </Field>
                  <IconButton
                    label={`Delete grade ${row.letter}`.trim()}
                    icon={<Trash2 aria-hidden="true" />}
                    disabled={rows.length <= 1}
                    onClick={() => setRows((current) => current.filter((candidate) => candidate.id !== row.id))}
                  />
                </li>
              ))}
            </ul>
            <div>
              <Button
                variant="secondary"
                size="sm"
                disabled={rows.length >= MAX_ROWS}
                onClick={() => {
                  const id = nextId.current;
                  nextId.current += 1;
                  setRows((current) => [...current, { id, letter: '', min: '0', points: '0' }]);
                }}
              >
                <Plus aria-hidden="true" />
                Add grade
              </Button>
            </div>
            {errors.scale ? <p className="text-[13px] font-medium text-danger">{errors.scale}</p> : null}
          </section>

          <section aria-labelledby="grade-rounding" className="flex flex-col gap-4">
            <h3 id="grade-rounding" className="text-sm font-semibold text-fg">
              Rounding
            </h3>
            <Switch checked={roundTotal} onChange={setRoundTotal} label="Round the total to a whole number" />
            <Field
              label="Do not round up into"
              error={errors.noBumpThresholds}
              hint="A total just below one of these stays as it is. For example 96.6 does not become 97."
              className="sm:max-w-xs"
            >
              <Input
                value={noBump}
                onChange={(event) => setNoBump(event.target.value)}
                disabled={!roundTotal}
                inputMode="decimal"
                autoComplete="off"
                className="tnum"
              />
            </Field>
            <Switch checked={capTotal} onChange={setCapTotal} label="Cap the total at 100" />
            {example !== null ? (
              <p className="text-[13px] leading-5 text-fg-muted tnum" aria-live="polite">
                Example: {example}.
              </p>
            ) : null}
          </section>
        </fieldset>

        {topError !== null ? <FormAlert>{topError}</FormAlert> : null}
        {hasErrors && topError === null ? <FormAlert>Check the highlighted fields.</FormAlert> : null}
        {disabled ? null : (
          <div>
            <Button type="submit" loading={save.pending}>
              Save grading
            </Button>
          </div>
        )}
      </form>
    </Card>
  );
}
