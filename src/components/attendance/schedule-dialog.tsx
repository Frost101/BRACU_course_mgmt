'use client';

import { useId, useMemo, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useAction } from '@/components/ui/use-action';
import { MAX_SCHEDULE_CLASSES } from '@/lib/validation/attendance';
import { formatDateLong, isISODate, weekdayOf } from '@/lib/dates';
import { generateSchedule } from '@/server/actions/attendance';
import { planSchedule, WEEKDAY_NAMES } from './schedule';

const PREVIEW_LIMIT = 6;

export function ScheduleDialog({
  courseId,
  today,
  existingDates,
  firstNumber,
  suggestedCount,
  onClose,
}: {
  courseId: string;
  today: string;
  existingDates: string[];
  firstNumber: number;
  suggestedCount: number;
  onClose: () => void;
}) {
  const formId = useId();
  const [startDate, setStartDate] = useState(today);
  const [weekdays, setWeekdays] = useState<number[]>(() => [weekdayOf(today)]);
  const [countText, setCountText] = useState(String(suggestedCount));
  const { run, pending, fieldErrors } = useAction(generateSchedule, { onSuccess: onClose });

  const count = Number(countText);
  const countValid = Number.isInteger(count) && count >= 1 && count <= MAX_SCHEDULE_CLASSES;
  const plan = useMemo(
    () =>
      isISODate(startDate) && countValid
        ? planSchedule({ startDate, weekdays, count, existingDates, firstNumber })
        : { classes: [], skipped: [] },
    [startDate, weekdays, count, countValid, existingDates, firstNumber],
  );

  function toggle(day: number, on: boolean) {
    setWeekdays((current) => (on ? [...current, day].sort() : current.filter((d) => d !== day)));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void run({ courseId, startDate, weekdays, count });
  }

  const first = plan.classes.slice(0, PREVIEW_LIMIT);
  const last = plan.classes.length > PREVIEW_LIMIT ? plan.classes.at(-1) : undefined;

  return (
    <Dialog
      open
      onClose={onClose}
      title="Generate schedule"
      description="Adds classes on the weekdays you pick. Dates that already have a class are skipped."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending} disabled={plan.classes.length === 0}>
            {plan.classes.length > 0 ? `Add ${plan.classes.length} ${plan.classes.length === 1 ? 'class' : 'classes'}` : 'Add classes'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Start date" error={fieldErrors.startDate}>
            <Input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} required />
          </Field>
          <Field label="Number of classes" error={fieldErrors.count}>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_SCHEDULE_CLASSES}
              value={countText}
              onChange={(event) => setCountText(event.target.value)}
              required
            />
          </Field>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-sm font-medium text-fg">Weekdays</legend>
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
            {WEEKDAY_NAMES.map((name, day) => (
              <div key={name} className="rounded-lg border border-line px-2 py-2 hover:bg-surface-2">
                <Checkbox label={name} checked={weekdays.includes(day)} onChange={(event) => toggle(day, event.target.checked)} />
              </div>
            ))}
          </div>
          {fieldErrors.weekdays ? (
            <p role="alert" className="text-[13px] leading-5 font-medium text-danger">
              {fieldErrors.weekdays}
            </p>
          ) : null}
        </fieldset>

        <div className="rounded-lg bg-canvas-subtle px-3 py-3" aria-live="polite">
          <p className="text-[13px] font-medium text-fg-muted">Preview</p>
          {plan.classes.length === 0 ? (
            <p className="mt-1 text-sm text-fg-muted">
              {weekdays.length === 0 ? 'Pick at least one weekday.' : 'No new dates with these settings.'}
            </p>
          ) : (
            <ul className="mt-1.5 flex flex-col gap-1 text-sm">
              {first.map((item) => (
                <li key={item.date} className="flex items-baseline justify-between gap-3">
                  <span className="tnum text-fg">{formatDateLong(item.date)}</span>
                  <span className="font-mono text-[13px] text-fg-muted">{item.label}</span>
                </li>
              ))}
              {last ? (
                <>
                  <li className="text-fg-faint">...</li>
                  <li className="flex items-baseline justify-between gap-3">
                    <span className="tnum text-fg">{formatDateLong(last.date)}</span>
                    <span className="font-mono text-[13px] text-fg-muted">{last.label}</span>
                  </li>
                </>
              ) : null}
            </ul>
          )}
          {plan.skipped.length > 0 ? (
            <p className="mt-2 text-[13px] text-fg-muted">
              Skipping {plan.skipped.length} {plan.skipped.length === 1 ? 'date that has' : 'dates that have'} a class already.
            </p>
          ) : null}
        </div>
      </form>
    </Dialog>
  );
}
