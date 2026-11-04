'use client';

import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useAction } from '@/components/ui/use-action';
import { fmt } from '@/lib/format';
import type { Aggregation } from '@/lib/grading';
import { createComponent, updateComponent } from '@/server/actions/assessments';
import type { ComponentFormValues } from './types';

const RULE_OPTIONS = [
  { value: 'sum', label: 'Total of marks' },
  { value: 'average', label: 'Average' },
  { value: 'best_n', label: 'Best N' },
] as const satisfies ReadonlyArray<{ value: Aggregation; label: string }>;

const BLANK: ComponentFormValues = {
  name: '',
  weight: 10,
  aggregation: 'sum',
  bestN: null,
  capAtWeight: true,
  decimals: 2,
};

const RULE_HINT: Record<Aggregation, string> = {
  sum: 'Adds the marks of all items and scales them to the weight.',
  average: 'Averages each item as a share of its maximum.',
  best_n: 'Counts only the best N items. Missing items count as 0.',
};

function parseNumber(text: string): number {
  const trimmed = text.trim();
  return trimmed === '' ? Number.NaN : Number(trimmed);
}

type Props = {
  courseId: string;
  /** Present when editing. */
  componentId?: string;
  initial?: ComponentFormValues;
  onClose: () => void;
};

/** Mount this only while it is open, so each opening starts from `initial`. */
export function ComponentDialog({ courseId, componentId, initial, onClose }: Props) {
  const formId = useId();
  const start = initial ?? BLANK;
  const [name, setName] = useState(initial ? start.name : '');
  const [weight, setWeight] = useState(fmt(start.weight));
  const [aggregation, setAggregation] = useState<Aggregation>(start.aggregation);
  const [bestN, setBestN] = useState(start.bestN === null ? '3' : String(start.bestN));
  const [capAtWeight, setCapAtWeight] = useState(start.capAtWeight);
  const [decimals, setDecimals] = useState(start.decimals === null ? 'none' : String(start.decimals));

  const create = useAction(createComponent, { onSuccess: onClose });
  const update = useAction(updateComponent, { onSuccess: onClose });
  const { pending, fieldErrors } = componentId ? update : create;

  function submit(event: FormEvent) {
    event.preventDefault();
    const values = {
      courseId,
      name,
      weight: parseNumber(weight),
      aggregation,
      bestN: aggregation === 'best_n' ? parseNumber(bestN) : null,
      capAtWeight,
      decimals: decimals === 'none' ? null : Number(decimals),
    };
    if (componentId) void update.run({ ...values, componentId });
    else void create.run(values);
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={componentId ? 'Edit component' : 'Add component'}
      description="A component is a group of items that adds up to part of the course total, like Quiz or Midterm."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            {componentId ? 'Save changes' : 'Add component'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label="Name" error={fieldErrors.name}>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            autoComplete="off"
            placeholder="Quiz"
            data-autofocus=""
          />
        </Field>
        <Field label="Weight" hint="Out of 100. All weights should add up to 100." error={fieldErrors.weight}>
          <Input
            value={weight}
            onChange={(event) => setWeight(event.target.value)}
            inputMode="decimal"
            autoComplete="off"
            className="max-w-32"
          />
        </Field>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-fg">How marks add up</span>
          <SegmentedControl
            aria-label="How marks add up"
            options={RULE_OPTIONS}
            value={aggregation}
            onChange={setAggregation}
            size="sm"
            className="self-start"
          />
          <p className="text-[13px] leading-5 text-fg-muted">{RULE_HINT[aggregation]}</p>
          {fieldErrors.aggregation ? (
            <p role="alert" className="text-[13px] leading-5 font-medium text-danger">
              {fieldErrors.aggregation}
            </p>
          ) : null}
        </div>
        {aggregation === 'best_n' ? (
          <Field label="N" hint="How many of the best items count." error={fieldErrors.bestN}>
            <Input
              value={bestN}
              onChange={(event) => setBestN(event.target.value)}
              inputMode="numeric"
              autoComplete="off"
              className="max-w-32"
            />
          </Field>
        ) : null}
        <Switch
          checked={capAtWeight}
          onChange={setCapAtWeight}
          label="Cap at the weight"
          description="The component score never goes above its weight, even with bonus marks."
        />
        <Field label="Rounding" error={fieldErrors.decimals}>
          <Select value={decimals} onChange={(event) => setDecimals(event.target.value)} className="max-w-56">
            <option value="none">No rounding</option>
            <option value="0">Whole numbers</option>
            <option value="1">1 decimal</option>
            <option value="2">2 decimals</option>
          </Select>
        </Field>
      </form>
    </Dialog>
  );
}
