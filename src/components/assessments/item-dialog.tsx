'use client';

import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useAction } from '@/components/ui/use-action';
import { fmt } from '@/lib/format';
import { createItem, updateItem } from '@/server/actions/assessments';
import type { ItemRowData } from './types';

type Props = {
  courseId: string;
  componentId: string;
  componentName: string;
  /** Whether this item may be a bonus item (Total of marks component with another regular item). */
  bonusAllowed: boolean;
  /** Present when editing. */
  item?: ItemRowData;
  onClose: () => void;
};

function parseNumber(text: string): number {
  const trimmed = text.trim();
  return trimmed === '' ? Number.NaN : Number(trimmed);
}

/** Mount this only while it is open, so each opening starts fresh. */
export function ItemDialog({ courseId, componentId, componentName, bonusAllowed, item, onClose }: Props) {
  const formId = useId();
  const [name, setName] = useState(item?.name ?? '');
  const [maxMarks, setMaxMarks] = useState(item ? fmt(item.maxMarks) : '');
  const [kind, setKind] = useState<'regular' | 'bonus'>(item?.kind ?? 'regular');
  const [coTag, setCoTag] = useState(item?.coTag ?? '');
  const [date, setDate] = useState(item?.date ?? '');

  const create = useAction(createItem, { onSuccess: onClose });
  const update = useAction(updateItem, { onSuccess: onClose });
  const { pending, fieldErrors } = item ? update : create;

  function submit(event: FormEvent) {
    event.preventDefault();
    const values = {
      courseId,
      name,
      maxMarks: parseNumber(maxMarks),
      kind,
      coTag: coTag.trim() === '' ? null : coTag,
      date: date === '' ? null : date,
    };
    if (item) void update.run({ ...values, itemId: item.id });
    else void create.run({ ...values, componentId });
  }

  const showKind = bonusAllowed || kind === 'bonus';

  return (
    <Dialog
      open
      onClose={onClose}
      title={item ? 'Edit item' : 'Add item'}
      description={`In ${componentName}.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            {item ? 'Save changes' : 'Add item'}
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
            placeholder="Quiz 1"
            data-autofocus=""
          />
        </Field>
        <Field label="Maximum marks" error={fieldErrors.maxMarks}>
          <Input
            value={maxMarks}
            onChange={(event) => setMaxMarks(event.target.value)}
            inputMode="decimal"
            autoComplete="off"
            className="max-w-32"
          />
        </Field>
        {showKind ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-fg">Kind</span>
            <SegmentedControl
              aria-label="Kind"
              size="sm"
              className="self-start"
              value={kind}
              onChange={setKind}
              options={[
                { value: 'regular', label: 'Regular' },
                { value: 'bonus', label: 'Bonus', disabled: !bonusAllowed },
              ]}
            />
            <p className="text-[13px] leading-5 text-fg-muted">
              A bonus item adds marks on top of the total and does not count toward the maximum.
            </p>
            {fieldErrors.kind ? (
              <p role="alert" className="text-[13px] leading-5 font-medium text-danger">
                {fieldErrors.kind}
              </p>
            ) : null}
          </div>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Course outcome (optional)" error={fieldErrors.coTag}>
            <Input
              value={coTag}
              onChange={(event) => setCoTag(event.target.value)}
              maxLength={20}
              autoComplete="off"
              placeholder="CO1"
            />
          </Field>
          <Field label="Date (optional)" error={fieldErrors.date}>
            <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>
        </div>
      </form>
    </Dialog>
  );
}
