'use client';

import { ClipboardPaste, Plus } from 'lucide-react';
import { useId, useMemo, useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PasteDialog } from '@/components/ui/paste-dialog';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useAction } from '@/components/ui/use-action';
import { fmt, fmtPercent, fmtSigned } from '@/lib/format';
import { FLAG_THRESHOLD, type CaseStatus } from '@/lib/validation/integrity';
import { createCase, pasteCases, updateCase } from '@/server/actions/integrity';
import { parseCasePaste, parsePercentCell, readPastedRows, type FractionMode } from './paste';
import { StatusBadge } from './status-badge';

export type ItemOption = { id: string; name: string; componentName: string };
export type ComponentOption = { id: string; name: string };
export type StudentOption = { id: string; code: string; name: string };

const NONE = '';

type Shared = {
  courseId: string;
  items: ReadonlyArray<ItemOption>;
  components: ReadonlyArray<ComponentOption>;
};

function ItemSelect({ value, onChange, items, error }: { value: string; onChange: (value: string) => void; items: ReadonlyArray<ItemOption>; error?: string }) {
  return (
    <Field label="Item" error={error}>
      <Select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value={NONE}>No item, use a title</option>
        {items.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name} ({item.componentName})
          </option>
        ))}
      </Select>
    </Field>
  );
}

function PenaltyTargetSelect({
  value,
  onChange,
  components,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  components: ReadonlyArray<ComponentOption>;
  error?: string;
}) {
  return (
    <Field label="Penalty applies to" error={error}>
      <Select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value={NONE}>Course total</option>
        {components.map((component) => (
          <option key={component.id} value={component.id}>
            {component.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

type PercentParse = { ok: true; value: number | null } | { ok: false; error: string };

function parsePercentField(text: string): PercentParse {
  const cell = parsePercentCell(text);
  if (cell.kind === 'blank') return { ok: true, value: null };
  if (cell.kind !== 'number' || cell.value > 100) return { ok: false, error: 'Enter a number from 0 to 100.' };
  return { ok: true, value: cell.value };
}

function parsePenaltyField(text: string): PercentParse {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: true, value: null };
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return { ok: false, error: 'Enter a positive number.' };
  const value = Number(trimmed);
  if (Math.abs(value * 100 - Math.round(value * 100)) >= 1e-6) return { ok: false, error: 'Use at most 2 decimals.' };
  return { ok: true, value };
}

type ToolbarProps = Shared & {
  /** Active students only. */
  students: ReadonlyArray<StudentOption>;
};

/** The Add case and Paste report buttons for the page header, with their dialogs. */
export function IntegrityToolbar(props: ToolbarProps) {
  const [dialog, setDialog] = useState<'add' | 'paste' | null>(null);
  return (
    <>
      <Button variant="secondary" onClick={() => setDialog('paste')}>
        <ClipboardPaste aria-hidden="true" />
        Paste report
      </Button>
      <Button onClick={() => setDialog('add')}>
        <Plus aria-hidden="true" />
        Add case
      </Button>
      {dialog === 'add' ? <CaseDialog {...props} mode="create" onClose={() => setDialog(null)} /> : null}
      {dialog === 'paste' ? <PasteReportFlow {...props} onClose={() => setDialog(null)} /> : null}
    </>
  );
}

export type EditableCase = {
  id: string;
  name: string;
  studentCode: string;
  itemId: string | null;
  title: string;
  similarity: number | null;
  aiPercent: number | null;
  link: string | null;
  status: CaseStatus;
  penaltyPoints: number | null;
  penaltyComponentId: string | null;
  showToStudent: boolean;
  note: string | null;
};

type CaseDialogProps =
  | (Shared & { students: ReadonlyArray<StudentOption>; mode: 'create'; onClose: () => void })
  | (Shared & { mode: 'edit'; entry: EditableCase; onClose: () => void });

export function CaseDialog(props: CaseDialogProps) {
  const { courseId, items, components, onClose } = props;
  const entry = props.mode === 'edit' ? props.entry : null;
  const formId = useId();
  const [enrollmentId, setEnrollmentId] = useState('');
  const [itemId, setItemId] = useState(entry?.itemId ?? NONE);
  const [title, setTitle] = useState(entry?.title ?? '');
  const [similarity, setSimilarity] = useState(fmt(entry?.similarity));
  const [aiPercent, setAiPercent] = useState(fmt(entry?.aiPercent));
  const [link, setLink] = useState(entry?.link ?? '');
  const [status, setStatus] = useState<CaseStatus>(entry?.status ?? 'open');
  const [penalty, setPenalty] = useState(fmt(entry?.penaltyPoints));
  const [penaltyTarget, setPenaltyTarget] = useState(entry?.penaltyComponentId ?? NONE);
  const [show, setShow] = useState(entry?.showToStudent ?? true);
  const [note, setNote] = useState(entry?.note ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const create = useAction(createCase, { onSuccess: onClose });
  const update = useAction(updateCase, { onSuccess: onClose });
  const pending = create.pending || update.pending;
  const fieldErrors = { ...(entry ? update.fieldErrors : create.fieldErrors), ...errors };

  async function submit(event: FormEvent) {
    event.preventDefault();
    const sim = parsePercentField(similarity);
    const ai = parsePercentField(aiPercent);
    const pen = parsePenaltyField(penalty);
    const next: Record<string, string> = {};
    if (!sim.ok) next.similarity = sim.error;
    if (!ai.ok) next.aiPercent = ai.error;
    if (status === 'penalized' && !pen.ok) next.penaltyPoints = pen.error;
    if (props.mode === 'create' && enrollmentId === '') next.enrollmentId = 'Choose a student.';
    setErrors(next);
    if (!sim.ok || !ai.ok || !pen.ok || Object.keys(next).length > 0) return;
    const fields = {
      courseId,
      itemId: itemId === NONE ? null : itemId,
      title,
      similarity: sim.value,
      aiPercent: ai.value,
      link,
      status,
      penaltyPoints: status === 'penalized' ? pen.value : null,
      penaltyComponentId: penaltyTarget === NONE ? null : penaltyTarget,
      showToStudent: show,
      note,
    };
    if (entry) await update.run({ ...fields, caseId: entry.id });
    else await create.run({ ...fields, enrollmentId });
  }

  const chosenItem = items.find((item) => item.id === itemId);

  return (
    <Dialog
      open
      onClose={onClose}
      title={entry ? 'Edit case' : 'Add case'}
      description={
        entry ? (
          <>
            {entry.name} <span className="font-mono">{entry.studentCode}</span>
          </>
        ) : (
          'Record a similarity or AI report for one student.'
        )
      }
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            {entry ? 'Save' : 'Add case'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        {props.mode === 'create' ? (
          <Field label="Student" error={fieldErrors.enrollmentId}>
            <Select value={enrollmentId} onChange={(event) => setEnrollmentId(event.target.value)} required data-autofocus="">
              <option value="">Choose a student</option>
              {props.students.map((student) => (
                <option key={student.id} value={student.id}>
                  {student.code} {student.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <ItemSelect value={itemId} onChange={setItemId} items={items} error={fieldErrors.itemId} />
          <Field
            label="Title"
            hint={chosenItem ? 'Leave blank to use the item name.' : 'Needed when no item is chosen.'}
            error={fieldErrors.title}
          >
            <Input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={200}
              autoComplete="off"
              placeholder={chosenItem ? chosenItem.name : 'Project report'}
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Similarity %" error={fieldErrors.similarity}>
            <Input value={similarity} onChange={(event) => setSimilarity(event.target.value)} inputMode="decimal" autoComplete="off" className="tnum" />
          </Field>
          <Field label="AI %" error={fieldErrors.aiPercent}>
            <Input value={aiPercent} onChange={(event) => setAiPercent(event.target.value)} inputMode="decimal" autoComplete="off" className="tnum" />
          </Field>
        </div>
        <Field label="Report link" hint="Optional. Must start with http:// or https://." error={fieldErrors.link}>
          <Input
            type="url"
            inputMode="url"
            value={link}
            onChange={(event) => setLink(event.target.value)}
            maxLength={2000}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
        </Field>
        <Field label="Status">
          <SegmentedControl<CaseStatus>
            aria-label="Status"
            value={status}
            onChange={setStatus}
            options={[
              { value: 'open', label: 'Open' },
              { value: 'penalized', label: 'Penalized' },
              { value: 'cleared', label: 'Cleared' },
            ]}
          />
        </Field>
        {status === 'penalized' ? (
          <div className="flex flex-col gap-4 rounded-lg border border-line bg-canvas-subtle p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Penalty points" hint="Points taken off. Leave blank for none." error={fieldErrors.penaltyPoints}>
                <Input value={penalty} onChange={(event) => setPenalty(event.target.value)} inputMode="decimal" autoComplete="off" placeholder="2" className="tnum" />
              </Field>
              <PenaltyTargetSelect value={penaltyTarget} onChange={setPenaltyTarget} components={components} error={fieldErrors.penaltyComponentId} />
            </div>
            <Switch checked={show} onChange={setShow} label="Show to student" description="Students see the penalty and its reason on their page." />
          </div>
        ) : null}
        <Field label="Note" hint="Only you see this." error={fieldErrors.note}>
          <Textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} maxLength={1000} />
        </Field>
      </form>
    </Dialog>
  );
}

function PasteReportFlow(props: ToolbarProps & { onClose: () => void }) {
  const [rows, setRows] = useState<string[][] | null>(null);
  if (rows === null) {
    return (
      <PasteDialog
        open
        onClose={props.onClose}
        title="Paste a similarity report"
        description="One row per student: ID, similarity, AI %, link, and an optional penalty. Copy them from Excel or Sheets."
        parse={readPastedRows}
        onConfirm={setRows}
        confirmLabel="Review"
        placeholder={'21301001\t34%\t*%\thttps://example.edu/report/1\t-2'}
      />
    );
  }
  return <PasteReviewDialog {...props} rows={rows} onBack={() => setRows(null)} />;
}

function PasteReviewDialog({ courseId, items, components, students, rows, onClose, onBack }: ToolbarProps & { rows: string[][]; onClose: () => void; onBack: () => void }) {
  const formId = useId();
  const [itemId, setItemId] = useState(NONE);
  const [title, setTitle] = useState('');
  const [penaltyTarget, setPenaltyTarget] = useState(NONE);
  const [show, setShow] = useState(true);
  const [mode, setMode] = useState<FractionMode>('auto');
  const summary = useMemo(() => parseCasePaste(rows, students, mode), [rows, students, mode]);
  const { run, pending, fieldErrors } = useAction(pasteCases, {
    onSuccess: onClose,
    successMessage: (data) => `Added ${data.count} ${data.count === 1 ? 'case' : 'cases'}.`,
  });
  const anyFractions = summary.fractionColumns.similarity || summary.fractionColumns.ai;
  const hasPenalty = summary.ready.some((row) => row.penalty !== null);
  const chosenItem = items.find((item) => item.id === itemId);
  const hasTitle = itemId !== NONE || title.trim() !== '';
  const skipped = summary.rows.length - summary.ready.length;
  const penalized = summary.ready.filter((row) => row.status === 'penalized').length;

  async function submit(event: FormEvent) {
    event.preventDefault();
    await run({
      courseId,
      itemId: itemId === NONE ? null : itemId,
      title,
      penaltyComponentId: penaltyTarget === NONE ? null : penaltyTarget,
      showToStudent: show,
      rows: summary.ready.flatMap((row) =>
        row.enrollmentId === null
          ? []
          : [
              {
                enrollmentId: row.enrollmentId,
                similarity: row.similarity,
                aiPercent: row.aiPercent,
                aiHidden: row.aiHidden,
                link: row.link,
                penalty: row.penalty,
              },
            ],
      ),
    });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Review pasted report"
      description={`${summary.ready.length} of ${summary.rows.length} rows are ready.`}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onBack}>
            Back
          </Button>
          <Button type="submit" form={formId} loading={pending} disabled={summary.ready.length === 0 || !hasTitle}>
            {`Add ${summary.ready.length} ${summary.ready.length === 1 ? 'case' : 'cases'}`}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <ItemSelect value={itemId} onChange={setItemId} items={items} error={fieldErrors.itemId} />
          <Field label="Title" hint={chosenItem ? 'Leave blank to use the item name.' : 'Needed when no item is chosen.'} error={fieldErrors.title}>
            <Input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={200}
              autoComplete="off"
              placeholder={chosenItem ? chosenItem.name : 'Project report'}
            />
          </Field>
        </div>
        {hasPenalty ? (
          <div className="flex flex-col gap-4 rounded-lg border border-line bg-canvas-subtle p-4">
            <PenaltyTargetSelect value={penaltyTarget} onChange={setPenaltyTarget} components={components} />
            <Switch checked={show} onChange={setShow} label="Show penalties to students" />
          </div>
        ) : null}
        {anyFractions ? (
          <div className="rounded-lg border border-primary/30 bg-primary-soft p-4">
            <Switch
              checked={mode === 'auto'}
              onChange={(checked) => setMode(checked ? 'auto' : 'asGiven')}
              label="Read values of 1 or less as fractions"
              description={
                mode === 'auto'
                  ? `${columnsRead(summary.fractionColumns)} multiplied by 100, so 0.62 reads as 62%. Turn this off to use the values as given.`
                  : 'Values are used as given, so 0.62 stays 0.62%.'
              }
            />
          </div>
        ) : null}
        <ul className="flex flex-col gap-1 text-[13px] text-fg-muted">
          <li>
            {penalized} penalized, {summary.ready.filter((row) => row.status === 'open').length} open,{' '}
            {summary.ready.filter((row) => row.status === 'cleared').length} cleared.
          </li>
          {summary.hiddenAi > 0 ? <li>AI under 20% (*%) is saved as a note, with no AI value ({summary.hiddenAi}).</li> : null}
          {summary.droppedLinks > 0 ? (
            <li className="text-warning">
              {summary.droppedLinks} {summary.droppedLinks === 1 ? 'link was' : 'links were'} dropped. Links must start with http or https.
            </li>
          ) : null}
          {skipped > 0 ? (
            <li className="font-medium text-danger">
              {skipped} {skipped === 1 ? 'row is' : 'rows are'} skipped
              {summary.unknownIds > 0 ? `: ${summary.unknownIds} unknown ${summary.unknownIds === 1 ? 'ID' : 'IDs'}` : ''}
              {summary.invalidValues > 0 ? `${summary.unknownIds > 0 ? ', ' : ': '}${summary.invalidValues} invalid` : ''}.
            </li>
          ) : null}
        </ul>
        <div className="rounded-lg border border-line">
          <Table containerClassName="max-h-64 overflow-y-auto">
            <THead className="sticky top-0 z-10">
              <TR>
                <TH>Student</TH>
                <TH className="text-right">Similarity</TH>
                <TH className="text-right">AI</TH>
                <TH>Status</TH>
                <TH className="text-right">Penalty</TH>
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
                    <Percent value={row.similarity} />
                  </TD>
                  <TD className="tnum py-2 text-right">{row.aiHidden ? <span className="text-fg-muted">*%</span> : <Percent value={row.aiPercent} />}</TD>
                  <TD className="py-2">
                    {row.problems.length > 0 ? <Badge tone="danger">{row.problems.join(' ')}</Badge> : <StatusBadge status={row.status} />}
                  </TD>
                  <TD className="tnum py-2 text-right">
                    {row.penalty !== null ? <span className="font-medium text-danger">{fmtSigned(-row.penalty)}</span> : <span className="text-fg-faint">-</span>}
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

function columnsRead(columns: { similarity: boolean; ai: boolean }): string {
  if (columns.similarity && columns.ai) return 'Similarity and AI % are';
  return columns.similarity ? 'Similarity is' : 'AI % is';
}

function Percent({ value }: { value: number | null }) {
  if (value === null) return <span className="text-fg-faint">-</span>;
  return <span className={value >= FLAG_THRESHOLD ? 'font-medium text-danger' : undefined}>{fmtPercent(value)}</span>;
}
