'use client';

import { ClipboardPaste, Plus } from 'lucide-react';
import { useId, useMemo, useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PasteDialog } from '@/components/ui/paste-dialog';
import { Select } from '@/components/ui/select';
import { StudentMultiSelect, type StudentOption } from '@/components/ui/student-multi-select';
import { Switch } from '@/components/ui/switch';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { useAction } from '@/components/ui/use-action';
import { fmtSigned } from '@/lib/format';
import { REASON_LIMIT } from '@/lib/validation/adjustments';
import { createAdjustments, pasteAdjustments, updateAdjustment } from '@/server/actions/adjustments';
import { parseAdjustmentPaste, parsePoints, readPastedRows } from './paste';

export type ComponentOption = { id: string; name: string };

const TOTAL_VALUE = '';

function TargetSelect({
  value,
  onChange,
  components,
  label = 'Applies to',
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  components: ReadonlyArray<ComponentOption>;
  label?: string;
  error?: string;
}) {
  const name = components.find((component) => component.id === value)?.name;
  // Points on a component are marks of that component, weighted like its items (see computeComponentScore).
  const hint = name === undefined ? 'Added to the course total as they are.' : `Counted as ${name} marks, before weighting.`;
  return (
    <Field label={label} hint={hint} error={error}>
      <Select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value={TOTAL_VALUE}>Course total</option>
        {components.map((component) => (
          <option key={component.id} value={component.id}>
            {component.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

function DateField({ value, onChange, error }: { value: string; onChange: (value: string) => void; error?: string }) {
  return (
    <Field label="Date" error={error}>
      <Input type="date" value={value} onChange={(event) => onChange(event.target.value)} required className="tnum" />
    </Field>
  );
}

type ToolbarProps = {
  courseId: string;
  /** Today in the app time zone (YYYY-MM-DD), the default date. */
  today: string;
  /** Active students only. */
  students: ReadonlyArray<StudentOption>;
  components: ReadonlyArray<ComponentOption>;
};

/** The Add and Paste buttons for the page header, with their dialogs. */
export function AdjustmentToolbar({ courseId, today, students, components }: ToolbarProps) {
  const [dialog, setDialog] = useState<'add' | 'paste' | null>(null);
  return (
    <>
      <Button variant="secondary" onClick={() => setDialog('paste')}>
        <ClipboardPaste aria-hidden="true" />
        Paste
      </Button>
      <Button onClick={() => setDialog('add')}>
        <Plus aria-hidden="true" />
        Add
      </Button>
      {dialog === 'add' ? (
        <AddAdjustmentDialog courseId={courseId} today={today} students={students} components={components} onClose={() => setDialog(null)} />
      ) : null}
      {dialog === 'paste' ? (
        <PasteAdjustmentsFlow courseId={courseId} today={today} students={students} components={components} onClose={() => setDialog(null)} />
      ) : null}
    </>
  );
}

function AddAdjustmentDialog({ courseId, today, students, components, onClose }: ToolbarProps & { onClose: () => void }) {
  const formId = useId();
  const [selected, setSelected] = useState<string[]>([]);
  const [target, setTarget] = useState(TOTAL_VALUE);
  const [points, setPoints] = useState('');
  const [reason, setReason] = useState('');
  const [date, setDate] = useState(today);
  const [visible, setVisible] = useState(true);
  const [pointsError, setPointsError] = useState<string | null>(null);
  const { run, pending, fieldErrors } = useAction(createAdjustments, { onSuccess: onClose });

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = parsePoints(points);
    if (!parsed.ok) {
      setPointsError(parsed.error);
      return;
    }
    setPointsError(null);
    await run({
      courseId,
      enrollmentIds: selected,
      componentId: target === TOTAL_VALUE ? null : target,
      points: parsed.value,
      reason,
      date,
      visibleToStudent: visible,
    });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Add bonus or penalty"
      description="Adds the same points to each student you choose."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending} disabled={selected.length === 0}>
            {selected.length > 1 ? `Add for ${selected.length} students` : 'Add'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Students" error={fieldErrors.enrollmentIds}>
          <StudentMultiSelect options={students} value={selected} onChange={setSelected} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <TargetSelect value={target} onChange={setTarget} components={components} error={fieldErrors.componentId} />
          <Field label="Points" hint="Use a minus sign for a penalty, such as -1.5." error={pointsError ?? fieldErrors.points}>
            <Input
              value={points}
              onChange={(event) => setPoints(event.target.value)}
              inputMode="decimal"
              autoComplete="off"
              placeholder="+2"
              className="tnum"
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Reason" error={fieldErrors.reason}>
            <Input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={REASON_LIMIT} autoComplete="off" required />
          </Field>
          <DateField value={date} onChange={setDate} error={fieldErrors.date} />
        </div>
        <Switch checked={visible} onChange={setVisible} label="Show to student" description="Students see the points and the reason on their page." />
      </form>
    </Dialog>
  );
}

export type EditableAdjustment = {
  id: string;
  name: string;
  studentCode: string;
  componentId: string | null;
  points: number;
  reason: string;
  /** YYYY-MM-DD. */
  date: string;
  visible: boolean;
};

export function EditAdjustmentDialog({
  courseId,
  adjustment,
  components,
  onClose,
}: {
  courseId: string;
  adjustment: EditableAdjustment;
  components: ReadonlyArray<ComponentOption>;
  onClose: () => void;
}) {
  const formId = useId();
  const [target, setTarget] = useState(adjustment.componentId ?? TOTAL_VALUE);
  const [points, setPoints] = useState(String(adjustment.points));
  const [reason, setReason] = useState(adjustment.reason);
  const [date, setDate] = useState(adjustment.date);
  const [visible, setVisible] = useState(adjustment.visible);
  const [pointsError, setPointsError] = useState<string | null>(null);
  const { run, pending, fieldErrors } = useAction(updateAdjustment, { onSuccess: onClose });

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = parsePoints(points);
    if (!parsed.ok) {
      setPointsError(parsed.error);
      return;
    }
    setPointsError(null);
    await run({
      courseId,
      adjustmentId: adjustment.id,
      componentId: target === TOTAL_VALUE ? null : target,
      points: parsed.value,
      reason,
      date,
      visibleToStudent: visible,
    });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Edit bonus or penalty"
      description={
        <>
          {adjustment.name} <span className="font-mono">{adjustment.studentCode}</span>
        </>
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            Save
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <TargetSelect value={target} onChange={setTarget} components={components} error={fieldErrors.componentId} />
          <Field label="Points" error={pointsError ?? fieldErrors.points}>
            <Input
              value={points}
              onChange={(event) => setPoints(event.target.value)}
              inputMode="decimal"
              autoComplete="off"
              className="tnum"
              data-autofocus=""
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Reason" error={fieldErrors.reason}>
            <Input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={REASON_LIMIT} autoComplete="off" required />
          </Field>
          <DateField value={date} onChange={setDate} error={fieldErrors.date} />
        </div>
        <Switch checked={visible} onChange={setVisible} label="Show to student" />
      </form>
    </Dialog>
  );
}

function PasteAdjustmentsFlow({ courseId, today, students, components, onClose }: ToolbarProps & { onClose: () => void }) {
  const [rows, setRows] = useState<string[][] | null>(null);
  if (rows === null) {
    return (
      <PasteDialog
        open
        onClose={onClose}
        title="Paste bonus or penalty points"
        description="One row per student: ID, points, and an optional reason. Copy them from Excel or Sheets. You pick one date for all rows on the next step."
        parse={readPastedRows}
        onConfirm={setRows}
        confirmLabel="Review"
        placeholder={'21301001\t+2\tHelped in the lab\n21301002\t-1\tLate submission'}
      />
    );
  }
  return <PasteReviewDialog courseId={courseId} today={today} rows={rows} students={students} components={components} onClose={onClose} onBack={() => setRows(null)} />;
}

function PasteReviewDialog({
  courseId,
  today,
  rows,
  students,
  components,
  onClose,
  onBack,
}: ToolbarProps & { rows: string[][]; onClose: () => void; onBack: () => void }) {
  const formId = useId();
  const [target, setTarget] = useState(TOTAL_VALUE);
  const [defaultReason, setDefaultReason] = useState('');
  const [date, setDate] = useState(today);
  const [visible, setVisible] = useState(true);
  const summary = useMemo(() => parseAdjustmentPaste(rows, students), [rows, students]);
  const { run, pending, fieldErrors } = useAction(pasteAdjustments, {
    onSuccess: onClose,
    successMessage: (data) => `Added ${data.count} ${data.count === 1 ? 'entry' : 'entries'}.`,
  });
  const skipped = summary.rows.length - summary.ready.length;
  const needsReason = summary.ready.some((row) => row.reason === '') && defaultReason.trim() === '';

  async function submit(event: FormEvent) {
    event.preventDefault();
    await run({
      courseId,
      componentId: target === TOTAL_VALUE ? null : target,
      defaultReason,
      date,
      visibleToStudent: visible,
      rows: summary.ready.flatMap((row) =>
        row.enrollmentId !== null && row.points !== null ? [{ enrollmentId: row.enrollmentId, points: row.points, reason: row.reason }] : [],
      ),
    });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Review pasted points"
      description={`${summary.ready.length} of ${summary.rows.length} rows are ready.`}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onBack}>
            Back
          </Button>
          <Button type="submit" form={formId} loading={pending} disabled={summary.ready.length === 0 || needsReason}>
            {`Apply ${summary.ready.length} ${summary.ready.length === 1 ? 'row' : 'rows'}`}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <TargetSelect value={target} onChange={setTarget} components={components} error={fieldErrors.componentId} />
          <Field label="Reason for rows without one" error={fieldErrors.defaultReason}>
            <Input value={defaultReason} onChange={(event) => setDefaultReason(event.target.value)} maxLength={REASON_LIMIT} autoComplete="off" />
          </Field>
        </div>
        <DateField value={date} onChange={setDate} error={fieldErrors.date} />
        <Switch checked={visible} onChange={setVisible} label="Show to student" />
        {skipped > 0 ? (
          <p role="status" className="text-[13px] font-medium text-danger">
            {skipped} {skipped === 1 ? 'row is' : 'rows are'} skipped
            {summary.unknownIds > 0 ? `: ${summary.unknownIds} unknown ${summary.unknownIds === 1 ? 'ID' : 'IDs'}` : ''}
            {summary.invalidPoints > 0 ? `${summary.unknownIds > 0 ? ', ' : ': '}${summary.invalidPoints} invalid points` : ''}.
          </p>
        ) : null}
        <div className="rounded-lg border border-line">
          <Table containerClassName="max-h-64 overflow-y-auto">
            <THead className="sticky top-0 z-10">
              <TR>
                <TH>Student</TH>
                <TH className="text-right">Points</TH>
                <TH>Reason</TH>
              </TR>
            </THead>
            <TBody>
              {summary.rows.map((row) => (
                <TR key={row.line}>
                  <TD className="py-2">
                    {row.name ?? <span className="text-fg-muted">Unknown</span>}
                    <div className="font-mono text-[13px] text-fg-muted">{row.code}</div>
                  </TD>
                  <TD className="tnum py-2 text-right">
                    {row.points !== null ? (
                      <span className={row.points > 0 ? 'font-medium text-accent-ink' : 'font-medium text-danger'}>{fmtSigned(row.points)}</span>
                    ) : (
                      <span className="text-fg-faint">-</span>
                    )}
                  </TD>
                  <TD className="py-2">
                    {row.problems.length > 0 ? (
                      <Badge tone="danger">{row.problems.join(' ')}</Badge>
                    ) : (
                      (row.reason || <span className="text-fg-muted">{defaultReason.trim() || 'Needs a reason'}</span>)
                    )}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      </form>
    </Dialog>
  );
}
