'use client';

import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useAction } from '@/components/ui/use-action';
import { fmt } from '@/lib/format';
import { parseMark } from '@/lib/marks';
import type { FillBonusResult } from '@/lib/validation/marks';
import { fillBonusFromAttendance } from '@/server/actions/marks';
import { countByBand, defaultBonusValues } from './grid-logic';
import type { AttendanceBands } from './types';

type Props = {
  courseId: string;
  itemId: string;
  itemName: string;
  maxMarks: number;
  attendance: AttendanceBands;
  activeEnrollmentIds: string[];
  /** Active students who already have a mark on this item. */
  existingMarks: number;
  onFilled: (result: FillBonusResult) => void;
  onClose: () => void;
};

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function FillBonusDialog({
  courseId,
  itemId,
  itemName,
  maxMarks,
  attendance,
  activeEnrollmentIds,
  existingMarks,
  onFilled,
  onClose,
}: Props) {
  const formId = useId();
  const { bands, bandOf } = attendance;
  // Highest band first, whatever order the settings keep them in.
  const order = bands.map((_, index) => index).sort((a, b) => (bands[b]?.min ?? 0) - (bands[a]?.min ?? 0));
  const defaults = defaultBonusValues(bands.length, maxMarks);
  const [texts, setTexts] = useState<string[]>(() => {
    const out = bands.map(() => '0');
    order.forEach((bandIndex, rank) => {
      out[bandIndex] = fmt(defaults[rank] ?? 0);
    });
    return out;
  });
  const [errors, setErrors] = useState<Record<number, string>>({});
  const counts = countByBand(bandOf, activeEnrollmentIds, bands.length);

  const fill = useAction(fillBonusFromAttendance, {
    onSuccess: (data) => {
      onFilled(data);
      onClose();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const values: number[] = [];
    const found: Record<number, string> = {};
    texts.forEach((text, index) => {
      const parsed = parseMark(text, maxMarks);
      if (!parsed.ok) found[index] = parsed.error;
      else if (parsed.value === null) found[index] = 'Enter a number.';
      else values.push(parsed.value);
    });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    void fill.run({ courseId, itemId, values });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Fill ${itemName} from attendance`}
      description={`Each student gets the marks of their attendance band, up to ${fmt(maxMarks)}.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={fill.pending}>
            Fill marks
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <ul className="divide-y divide-line rounded-lg border border-line">
          {order.map((bandIndex) => {
            const band = bands[bandIndex];
            if (!band) return null;
            const inputId = `${formId}-band-${bandIndex}`;
            const error = errors[bandIndex];
            return (
              <li key={bandIndex} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-0">
                  <label htmlFor={inputId} className="text-sm font-medium text-fg">
                    {band.label}
                  </label>
                  <p className="tnum text-[13px] text-fg-muted">
                    {fmt(band.min)}% and above, {plural(counts.perBand[bandIndex] ?? 0, 'student', 'students')}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Input
                    id={inputId}
                    value={texts[bandIndex] ?? ''}
                    onChange={(event) =>
                      setTexts((current) =>
                        current.map((text, index) => (index === bandIndex ? event.target.value : text)),
                      )
                    }
                    inputMode="decimal"
                    autoComplete="off"
                    aria-invalid={error ? true : undefined}
                    className="tnum w-24 text-right"
                  />
                  {error ? (
                    <p role="alert" className="text-[13px] leading-5 font-medium text-danger">
                      {error}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
        {counts.none > 0 ? (
          <p className="text-[13px] leading-5 text-fg-muted">
            {plural(counts.none, 'student has', 'students have')} no attendance percentage yet and will get no mark.
          </p>
        ) : null}
        {existingMarks > 0 ? (
          <p className="text-[13px] leading-5 text-fg-muted">
            {plural(existingMarks, 'existing mark is', 'existing marks are')} replaced. Withdrawn students are skipped.
          </p>
        ) : (
          <p className="text-[13px] leading-5 text-fg-muted">Withdrawn students are skipped.</p>
        )}
      </form>
    </Dialog>
  );
}
