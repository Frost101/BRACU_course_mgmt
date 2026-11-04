'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useAction } from '@/components/ui/use-action';
import { useConfirm } from '@/components/ui/confirm';
import { roundPercent } from '@/lib/attendance';
import { fmtPercent } from '@/lib/format';
import type { AttendanceSettings } from '@/lib/settings/course-settings';
import { parseDecimal } from '@/lib/validation/settings';
import { removeAttendanceStatus, saveAttendanceSettings } from '@/server/actions/course-settings';
import { FormAlert } from '@/components/auth/form-alert';

type StatusDraft = {
  key: string;
  code: string;
  label: string;
  credit: string;
  exportValue: '1' | '0';
  exclude: boolean;
  color: string;
};

type BandDraft = { id: number; min: string; label: string; tone: 'good' | 'ok' | 'warn' | 'bad' };

const CREDITS = ['0', '0.25', '0.5', '0.75', '1'] as const;
const TONES: Array<{ value: BandDraft['tone']; label: string }> = [
  { value: 'good', label: 'Good' },
  { value: 'ok', label: 'Fine' },
  { value: 'warn', label: 'Warning' },
  { value: 'bad', label: 'Bad' },
];
const MAX_STATUSES = 12;
const MAX_BANDS = 8;
const LOCAL_ERROR = 'Check the highlighted fields.';

function statusDraft(status: AttendanceSettings['statuses'][number]): StatusDraft {
  return {
    key: status.key,
    code: status.code,
    label: status.label,
    credit: String(status.credit),
    exportValue: status.exportValue === 1 ? '1' : '0',
    exclude: status.excludeFromTotal,
    color: status.color,
  };
}

function creditOptions(current: string): string[] {
  return CREDITS.includes(current as (typeof CREDITS)[number]) ? [...CREDITS] : [current, ...CREDITS];
}

type Props = {
  courseId: string;
  initial: AttendanceSettings;
  /** Attendance records per status key. */
  usage: Record<string, number>;
  disabled: boolean;
  /** Fallback colors for new statuses, taken from the defaults. */
  newColors: string[];
};

export function AttendanceCard({ courseId, initial, usage, disabled, newColors }: Props) {
  const confirm = useConfirm();
  const nextBandId = useRef(initial.bands.length);
  const [statuses, setStatuses] = useState<StatusDraft[]>(() => initial.statuses.map(statusDraft));
  const [presentKey, setPresentKey] = useState(initial.presentKey);
  const [absentKey, setAbsentKey] = useState(initial.absentKey);
  const [denominator, setDenominator] = useState(initial.denominator);
  const [planned, setPlanned] = useState(initial.plannedClasses === null ? '' : String(initial.plannedClasses));
  const [step, setStep] = useState(String(initial.roundingStep));
  const [mode, setMode] = useState(initial.roundingMode);
  const [threshold, setThreshold] = useState(String(initial.threshold));
  const [bands, setBands] = useState<BandDraft[]>(() =>
    initial.bands.map((band, index) => ({ id: index, min: String(band.min), label: band.label, tone: band.tone })),
  );
  const [note, setNote] = useState(initial.note);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const [removing, setRemoving] = useState<StatusDraft | null>(null);

  const save = useAction(saveAttendanceSettings, { successMessage: 'Attendance rules saved.' });
  const errors = { ...save.fieldErrors, ...localErrors };
  const savedKeys = new Set(initial.statuses.map((status) => status.key));

  function patchStatus(key: string, patch: Partial<StatusDraft>) {
    setStatuses((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function addStatus() {
    setStatuses((rows) => {
      let n = rows.length + 1;
      while (rows.some((row) => row.key === `s${n}`)) n += 1;
      const color = newColors[rows.length % Math.max(newColors.length, 1)] ?? '#2563C0';
      return [...rows, { key: `s${n}`, code: '', label: '', credit: '1', exportValue: '1', exclude: false, color }];
    });
  }

  async function askRemove(row: StatusDraft) {
    if (statuses.length <= 1) return;
    const used = usage[row.key] ?? 0;
    const savedPresentOrAbsent = initial.presentKey === row.key || initial.absentKey === row.key;
    if (savedKeys.has(row.key) && (used > 0 || savedPresentOrAbsent)) {
      setRemoving(row);
      return;
    }
    if (savedKeys.has(row.key)) {
      const yes = await confirm({
        title: `Delete status ${row.code || row.label}?`,
        body: 'No attendance records use it. The change is saved when you save the attendance rules.',
        confirmLabel: 'Delete status',
        tone: 'danger',
      });
      if (!yes) return;
    }
    setStatuses((rows) => rows.filter((candidate) => candidate.key !== row.key));
  }

  function afterRemoved(row: StatusDraft, replacementKey: string) {
    setStatuses((rows) => rows.filter((candidate) => candidate.key !== row.key));
    if (presentKey === row.key) setPresentKey(replacementKey);
    if (absentKey === row.key) setAbsentKey(replacementKey);
    setRemoving(null);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const problems: Record<string, string> = {};
    const builtStatuses = statuses.map((row, index) => {
      const credit = parseDecimal(row.credit);
      if (credit === null) problems[`statuses.${index}.credit`] = 'Enter a number from 0 to 1.';
      return {
        key: row.key,
        code: row.code.trim(),
        label: row.label.trim(),
        credit: credit ?? 0,
        excludeFromTotal: row.exclude,
        exportValue: row.exportValue === '1' ? (1 as const) : (0 as const),
        color: row.color,
      };
    });
    const builtBands = bands.map((band, index) => {
      const min = parseDecimal(band.min);
      if (min === null) problems[`bands.${index}.min`] = 'Enter a number from 0 to 100.';
      return { min: min ?? 0, label: band.label.trim(), tone: band.tone };
    });
    const thresholdValue = parseDecimal(threshold);
    if (thresholdValue === null) problems.threshold = 'Enter a number from 0 to 100.';
    let plannedValue: number | null = null;
    if (planned.trim() !== '') {
      const parsed = parseDecimal(planned);
      if (parsed === null || !Number.isInteger(parsed)) problems.plannedClasses = 'Enter a whole number.';
      else plannedValue = parsed;
    }
    setLocalErrors(problems);
    if (Object.keys(problems).length > 0) return;

    void save.run({
      courseId,
      attendance: {
        statuses: builtStatuses,
        presentKey,
        absentKey,
        denominator,
        plannedClasses: plannedValue,
        roundingStep: Number(step),
        roundingMode: mode,
        threshold: thresholdValue ?? 0,
        bands: builtBands,
        note,
      },
    });
  }

  const rounding = { roundingStep: Number(step), roundingMode: mode };
  const examples = [
    { attended: 11, total: 20 },
    { attended: 7, total: 23 },
  ].map(({ attended, total }) => {
    const percent = roundPercent((attended * 100) / total, rounding);
    return `${attended} of ${total} classes gives ${fmtPercent(percent)}`;
  });
  const topError = save.error !== null && Object.keys(save.fieldErrors).length === 0 ? save.error : null;
  const hasErrors = Object.keys(errors).length > 0;

  return (
    <Card title="Attendance rules" description="Status codes, how the percentage is worked out, and the remark bands students see.">
      <form onSubmit={submit} className="flex flex-col gap-6">
        <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-6">
          <section aria-labelledby="att-statuses" className="flex flex-col gap-3">
            <h3 id="att-statuses" className="text-sm font-semibold text-fg">
              Statuses
            </h3>
            <ul className="flex flex-col gap-3">
              {statuses.map((row, index) => (
                <li key={row.key} className="flex flex-wrap items-end gap-3 rounded-lg border border-line bg-canvas-subtle p-3">
                  <Field label="Color" className="w-16">
                    <input
                      type="color"
                      value={row.color}
                      onChange={(event) => patchStatus(row.key, { color: event.target.value.toUpperCase() })}
                      aria-label={`Color for ${row.label || 'new status'}`}
                      className="h-10 w-full cursor-pointer rounded-lg border border-line-strong bg-surface p-1 disabled:cursor-not-allowed disabled:opacity-60"
                    />
                  </Field>
                  <Field label="Code" error={errors[`statuses.${index}.code`]} className="w-20">
                    <Input
                      value={row.code}
                      onChange={(event) => patchStatus(row.key, { code: event.target.value })}
                      maxLength={3}
                      autoComplete="off"
                      className="font-mono"
                    />
                  </Field>
                  <Field label="Label" error={errors[`statuses.${index}.label`]} className="min-w-40 flex-1">
                    <Input value={row.label} onChange={(event) => patchStatus(row.key, { label: event.target.value })} autoComplete="off" />
                  </Field>
                  <Field label="Credit" error={errors[`statuses.${index}.credit`]} className="w-28">
                    <Select value={row.credit} onChange={(event) => patchStatus(row.key, { credit: event.target.value })}>
                      {creditOptions(row.credit).map((credit) => (
                        <option key={credit} value={credit}>
                          {credit}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Export value" className="w-28">
                    <Select
                      value={row.exportValue}
                      onChange={(event) => patchStatus(row.key, { exportValue: event.target.value === '1' ? '1' : '0' })}
                    >
                      <option value="1">1</option>
                      <option value="0">0</option>
                    </Select>
                  </Field>
                  <div className="flex h-10 items-center">
                    <Switch
                      checked={row.exclude}
                      onChange={(checked) => patchStatus(row.key, { exclude: checked })}
                      label="Exclude from total"
                    />
                  </div>
                  <IconButton
                    label={`Delete status ${row.code || row.label || ''}`.trim()}
                    icon={<Trash2 aria-hidden="true" />}
                    variant="ghost"
                    disabled={statuses.length <= 1}
                    onClick={() => void askRemove(row)}
                  />
                </li>
              ))}
            </ul>
            <div>
              <Button variant="secondary" size="sm" onClick={addStatus} disabled={statuses.length >= MAX_STATUSES}>
                <Plus aria-hidden="true" />
                Add status
              </Button>
            </div>
            {errors.statuses ? <p className="text-[13px] font-medium text-danger">{errors.statuses}</p> : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Present status" error={errors.presentKey} hint="Used by Mark all present.">
                <Select value={presentKey} onChange={(event) => setPresentKey(event.target.value)}>
                  {statuses.map((row) => (
                    <option key={row.key} value={row.key}>
                      {row.code} {row.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Absent status" error={errors.absentKey} hint="Counts as absent when nothing is marked.">
                <Select value={absentKey} onChange={(event) => setAbsentKey(event.target.value)}>
                  {statuses.map((row) => (
                    <option key={row.key} value={row.key}>
                      {row.code} {row.label}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </section>

          <section aria-labelledby="att-percent" className="flex flex-col gap-3">
            <h3 id="att-percent" className="text-sm font-semibold text-fg">
              Percentage
            </h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Divide by" error={errors.denominator}>
                <Select value={denominator} onChange={(event) => setDenominator(event.target.value === 'planned' ? 'planned' : 'held')}>
                  <option value="held">Classes held</option>
                  <option value="planned">Planned classes</option>
                </Select>
              </Field>
              <Field
                label="Planned classes"
                error={errors.plannedClasses}
                hint="Also used for how many classes a student can still miss."
              >
                <Input
                  value={planned}
                  onChange={(event) => setPlanned(event.target.value)}
                  inputMode="numeric"
                  autoComplete="off"
                  className="tnum"
                />
              </Field>
              <Field label="Rounding step" error={errors.roundingStep}>
                <Select value={step} onChange={(event) => setStep(event.target.value)}>
                  <option value="0">No rounding</option>
                  <option value="0.5">0.5</option>
                  <option value="1">1</option>
                </Select>
              </Field>
              <Field label="Rounding mode" error={errors.roundingMode}>
                <Select
                  value={mode}
                  onChange={(event) => setMode(event.target.value === 'floor' ? 'floor' : event.target.value === 'round' ? 'round' : 'ceil')}
                  disabled={step === '0'}
                >
                  <option value="ceil">Round up</option>
                  <option value="round">Round</option>
                  <option value="floor">Round down</option>
                </Select>
              </Field>
            </div>
            <p className="text-[13px] leading-5 text-fg-muted tnum" aria-live="polite">
              Example: {examples.join('. ')}.
            </p>
          </section>

          <section aria-labelledby="att-bands" className="flex flex-col gap-3">
            <h3 id="att-bands" className="text-sm font-semibold text-fg">
              Threshold and remarks
            </h3>
            <Field label="Minimum percentage to sit the final" error={errors.threshold} className="sm:max-w-xs">
              <Input value={threshold} onChange={(event) => setThreshold(event.target.value)} inputMode="decimal" autoComplete="off" className="tnum" />
            </Field>
            <ul className="flex flex-col gap-3">
              {bands.map((band, index) => (
                <li key={band.id} className="flex flex-wrap items-end gap-3">
                  <Field label="From %" error={errors[`bands.${index}.min`]} className="w-24">
                    <Input
                      value={band.min}
                      onChange={(event) => setBands((rows) => rows.map((row) => (row.id === band.id ? { ...row, min: event.target.value } : row)))}
                      inputMode="decimal"
                      autoComplete="off"
                      className="tnum"
                    />
                  </Field>
                  <Field label="Remark" error={errors[`bands.${index}.label`]} className="min-w-36 flex-1">
                    <Input
                      value={band.label}
                      onChange={(event) => setBands((rows) => rows.map((row) => (row.id === band.id ? { ...row, label: event.target.value } : row)))}
                      autoComplete="off"
                    />
                  </Field>
                  <Field label="Tone" className="w-32">
                    <Select
                      value={band.tone}
                      onChange={(event) => {
                        const tone = TONES.find((option) => option.value === event.target.value)?.value ?? 'ok';
                        setBands((rows) => rows.map((row) => (row.id === band.id ? { ...row, tone } : row)));
                      }}
                    >
                      {TONES.map((tone) => (
                        <option key={tone.value} value={tone.value}>
                          {tone.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <IconButton
                    label={`Delete remark ${band.label}`.trim()}
                    icon={<Trash2 aria-hidden="true" />}
                    disabled={bands.length <= 1}
                    onClick={() => setBands((rows) => rows.filter((row) => row.id !== band.id))}
                  />
                </li>
              ))}
            </ul>
            <div>
              <Button
                variant="secondary"
                size="sm"
                disabled={bands.length >= MAX_BANDS}
                onClick={() => {
                  const id = nextBandId.current;
                  nextBandId.current += 1;
                  setBands((rows) => [...rows, { id, min: '0', label: '', tone: 'ok' }]);
                }}
              >
                <Plus aria-hidden="true" />
                Add remark
              </Button>
            </div>
            <Field label="Note for students" error={errors.note} hint="Shown with the attendance figures in the student portal.">
              <Textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} maxLength={500} />
            </Field>
          </section>
        </fieldset>

        {topError !== null ? <FormAlert>{topError}</FormAlert> : null}
        {hasErrors && topError === null ? <FormAlert>{LOCAL_ERROR}</FormAlert> : null}
        {disabled ? null : (
          <div>
            <Button type="submit" loading={save.pending}>
              Save attendance rules
            </Button>
          </div>
        )}
      </form>
      {removing !== null ? (
        <ReplaceStatusDialog
          courseId={courseId}
          row={removing}
          used={usage[removing.key] ?? 0}
          others={initial.statuses.filter((status) => status.key !== removing.key)}
          onClose={() => setRemoving(null)}
          onRemoved={(replacementKey) => afterRemoved(removing, replacementKey)}
        />
      ) : null}
    </Card>
  );
}

type ReplaceProps = {
  courseId: string;
  row: StatusDraft;
  used: number;
  others: AttendanceSettings['statuses'];
  onClose: () => void;
  onRemoved: (replacementKey: string) => void;
};

function ReplaceStatusDialog({ courseId, row, used, others, onClose, onRemoved }: ReplaceProps) {
  const formId = useId();
  const [replacement, setReplacement] = useState(others[0]?.key ?? '');
  const { run, pending, fieldErrors } = useAction(removeAttendanceStatus);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const result = await run({ courseId, key: row.key, replacementKey: replacement === '' ? null : replacement });
    if (result.ok) onRemoved(replacement);
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Delete status ${row.code || row.label}?`}
      description={
        used > 0
          ? `${used} attendance ${used === 1 ? 'record uses' : 'records use'} this status. Choose the status they move to.`
          : 'This status is the present or absent status. Choose the status that replaces it.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="danger" loading={pending}>
            Move records and delete
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit}>
        <Field label="Replacement status" error={fieldErrors.replacementKey}>
          <Select value={replacement} onChange={(event) => setReplacement(event.target.value)} data-autofocus="">
            {others.map((status) => (
              <option key={status.key} value={status.key}>
                {status.code} {status.label}
              </option>
            ))}
          </Select>
        </Field>
      </form>
    </Dialog>
  );
}
