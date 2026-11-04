'use client';

import { useMemo, useState } from 'react';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { FilePicker } from '@/components/ui/file-picker';
import { Select } from '@/components/ui/select';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Switch } from '@/components/ui/switch';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { useAction } from '@/components/ui/use-action';
import { parseDelimited } from '@/lib/csv';
import { MAX_IMPORT_ROWS } from '@/lib/validation/roster';
import { applyRosterImport, previewRosterImport } from '@/server/actions/roster';
import type { RosterPreview, RosterPreviewRow } from '@/server/services/roster';
import {
  buildImportRows,
  COLUMN_FIELDS,
  detectMapping,
  dropBlankRows,
  FIELD_LABELS,
  type ColumnField,
  type ColumnMapping,
} from './import-mapping';

const MAX_FILE_BYTES = 2_000_000;
const SAMPLE = '24309999\tTest Student\ttest.student@example.edu';

const STATUS_LABEL: Record<RosterPreviewRow['status'], string> = {
  new: 'New',
  enroll: 'Enroll',
  update: 'Update',
  unchanged: 'Unchanged',
  error: 'Error',
};
const STATUS_TONE: Record<RosterPreviewRow['status'], BadgeTone> = {
  new: 'accent',
  enroll: 'primary',
  update: 'warning',
  unchanged: 'neutral',
  error: 'danger',
};
const STATUS_ORDER: RosterPreviewRow['status'][] = ['new', 'enroll', 'update', 'unchanged', 'error'];

type PreviewFilter = 'all' | 'issues';

export type ImportFormProps = {
  courseId: string;
  statuses: Array<{ key: string; label: string }>;
  /** Classes that already have attendance recorded. */
  heldCount: number;
  defaultStatusKey: string | null;
};

export function ImportForm({ courseId, statuses, heldCount, defaultStatusKey }: ImportFormProps) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [hasHeader, setHasHeader] = useState(false);
  const [mapping, setMapping] = useState<ColumnMapping>({ id: null, name: null, email: null, serial: null });
  const [updateExisting, setUpdateExisting] = useState(true);
  const [pastStatus, setPastStatus] = useState(defaultStatusKey ?? '');
  const [filter, setFilter] = useState<PreviewFilter>('all');
  const [preview, setPreview] = useState<{ signature: string; data: RosterPreview } | null>(null);

  const previewAction = useAction(previewRosterImport);
  const applyAction = useAction(applyRosterImport, {
    successMessage: (data) => `Imported ${data.added} new, ${data.enrolled} enrolled, ${data.updated} updated.`,
  });

  const rawRows = useMemo(() => dropBlankRows(parseDelimited(text, 'auto')), [text]);
  const rows = useMemo(() => buildImportRows(rawRows, mapping, hasHeader), [rawRows, mapping, hasHeader]);
  const signature = useMemo(() => JSON.stringify(rows), [rows]);
  const columnCount = rawRows.reduce((max, row) => Math.max(max, row.length), 0);
  const tooMany = rows.length > MAX_IMPORT_ROWS;
  const mappingReady = mapping.id !== null && mapping.name !== null;
  const canPreview = rows.length > 0 && !tooMany && mappingReady;
  const current = preview !== null && preview.signature === signature ? preview.data : null;

  function changeText(next: string) {
    setText(next);
    const detected = detectMapping(dropBlankRows(parseDelimited(next, 'auto')));
    setHasHeader(detected.hasHeader);
    setMapping(detected.mapping);
  }

  async function onFile(file: File) {
    if (file.size > MAX_FILE_BYTES) {
      toast.error('That file is too large. Use a file under 2 MB.');
      return;
    }
    try {
      changeText(await file.text());
    } catch {
      toast.error('That file could not be read.');
    }
  }

  function setColumn(field: ColumnField, value: string) {
    setMapping((previous) => ({ ...previous, [field]: value === '' ? null : Number(value) }));
  }

  function optionLabel(index: number): string {
    const header = rawRows[0]?.[index]?.trim();
    const sample = (hasHeader ? rawRows[1] : rawRows[0])?.[index]?.trim();
    const base = hasHeader && header ? header : `Column ${index + 1}`;
    return sample ? `${base} (${sample.slice(0, 24)})` : base;
  }

  async function runPreview() {
    const result = await previewAction.run({ courseId, rows });
    if (result.ok) setPreview({ signature, data: result.data });
  }

  const importCount = current ? current.counts.new + current.counts.enroll + (updateExisting ? current.counts.update : 0) : 0;

  async function runApply() {
    if (!current) return;
    await applyAction.run({
      courseId,
      rows,
      updateExisting,
      pastSessionsStatusKey: heldCount > 0 && pastStatus !== '' ? pastStatus : null,
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <Card title="Class list" description="Paste rows from Excel or Google Sheets, or choose a CSV or TSV file. One student per row.">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <Field label="Pasted rows" hint={`Up to ${MAX_IMPORT_ROWS} students. Columns: ID, name, email (optional), Sl (optional).`}>
            <Textarea
              value={text}
              onChange={(event) => changeText(event.target.value)}
              rows={10}
              wrap="off"
              spellCheck={false}
              placeholder={SAMPLE}
              className="font-mono text-[13px] leading-5 whitespace-pre"
            />
          </Field>
          <div className="flex flex-col justify-end">
            <FilePicker accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain" onFile={(file) => void onFile(file)} label="Choose a file" hint=".csv, .tsv or .txt, or drop it here" className="h-full justify-center" />
          </div>
        </div>
        {tooMany ? (
          <p role="alert" className="mt-3 text-sm font-medium text-danger">
            That is {rows.length} rows. Import at most {MAX_IMPORT_ROWS} at a time.
          </p>
        ) : null}
      </Card>

      {rawRows.length > 0 ? (
        <Card
          title="Columns"
          description={`${rows.length} ${rows.length === 1 ? 'row' : 'rows'} found. Check that each column is matched to the right field.`}
        >
          <div className="flex flex-col gap-4">
            <Switch
              checked={hasHeader}
              onChange={setHasHeader}
              label="First row is a heading"
              description="Turn this on when the first row holds column names such as ID and Name."
            />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {COLUMN_FIELDS.map((field) => (
                <Field key={field} label={`${FIELD_LABELS[field]}${field === 'id' || field === 'name' ? '' : ' (optional)'}`}>
                  <Select value={mapping[field] === null ? '' : String(mapping[field])} onChange={(event) => setColumn(field, event.target.value)}>
                    <option value="">{field === 'id' || field === 'name' ? 'Choose a column' : 'Not in the data'}</option>
                    {Array.from({ length: columnCount }, (_, index) => (
                      <option key={index} value={index}>
                        {optionLabel(index)}
                      </option>
                    ))}
                  </Select>
                </Field>
              ))}
            </div>
            {!mappingReady ? <p className="text-sm text-warning">Choose the ID and name columns to continue.</p> : null}
          </div>
        </Card>
      ) : null}

      {rawRows.length > 0 ? (
        <Card title="Options">
          <div className="flex flex-col gap-4">
            <Switch
              checked={updateExisting}
              onChange={setUpdateExisting}
              label="Update names and emails of existing students"
              description="When off, students already in the system keep their current name and email."
            />
            {heldCount > 0 ? (
              <Field
                label="Status for classes already held"
                hint={`${heldCount} ${heldCount === 1 ? 'class has' : 'classes have'} attendance recorded. New students get this status for them.`}
                className="max-w-sm"
              >
                <Select value={pastStatus} onChange={(event) => setPastStatus(event.target.value)}>
                  <option value="">Leave unmarked</option>
                  {statuses.map((status) => (
                    <option key={status.key} value={status.key}>
                      {status.label}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
          </div>
        </Card>
      ) : null}

      {rawRows.length > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => void runPreview()} loading={previewAction.pending} disabled={!canPreview}>
            Preview
          </Button>
          <p className="text-sm text-fg-muted">Nothing is saved until you import.</p>
        </div>
      ) : null}

      {current ? (
        <PreviewCard
          preview={current}
          filter={filter}
          onFilter={setFilter}
          updateExisting={updateExisting}
          importCount={importCount}
          importing={applyAction.pending}
          onImport={() => void runApply()}
        />
      ) : null}
    </div>
  );
}

function PreviewCard({
  preview,
  filter,
  onFilter,
  updateExisting,
  importCount,
  importing,
  onImport,
}: {
  preview: RosterPreview;
  filter: PreviewFilter;
  onFilter: (filter: PreviewFilter) => void;
  updateExisting: boolean;
  importCount: number;
  importing: boolean;
  onImport: () => void;
}) {
  const shown = filter === 'all' ? preview.rows : preview.rows.filter((row) => row.status === 'error' || row.warnings.length > 0);
  const { counts } = preview;
  return (
    <Card
      title="Preview"
      padding="none"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-fg-muted">
            {importCount === 0
              ? 'Nothing to import.'
              : counts.error > 0
                ? `${counts.error} ${counts.error === 1 ? 'row has' : 'rows have'} errors and will be skipped.`
                : 'Ready to import.'}
          </p>
          <Button onClick={onImport} loading={importing} disabled={importCount === 0}>
            Import {importCount} {importCount === 1 ? 'student' : 'students'}
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-5">
        {STATUS_ORDER.map((status) => (
          <div key={status} className="bg-surface px-4 py-3">
            <div className="tnum text-xl font-semibold text-fg">{counts[status]}</div>
            <div className="mt-0.5 text-[13px] text-fg-muted">{STATUS_LABEL[status]}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
        <SegmentedControl<PreviewFilter>
          size="sm"
          aria-label="Rows to show"
          value={filter}
          onChange={onFilter}
          options={[
            { value: 'all', label: `All ${preview.rows.length}` },
            { value: 'issues', label: 'Errors and warnings' },
          ]}
        />
      </div>
      <Table containerClassName="max-h-[34rem] border-t border-line">
        <THead className="sticky top-0 z-10">
          <TR>
            <TH className="w-12">Row</TH>
            <TH>Result</TH>
            <TH>ID</TH>
            <TH>Name</TH>
            <TH className="hidden md:table-cell">Email</TH>
            <TH>Notes</TH>
          </TR>
        </THead>
        <TBody>
          {shown.length === 0 ? (
            <TR>
              <TD colSpan={6} className="py-8 text-center text-fg-muted">
                No rows to show.
              </TD>
            </TR>
          ) : (
            shown.map((row) => (
              <TR key={row.index}>
                <TD className="tnum text-fg-muted">{row.index + 1}</TD>
                <TD>
                  <Badge tone={STATUS_TONE[row.status]}>{STATUS_LABEL[row.status]}</Badge>
                </TD>
                <TD className="font-mono text-[13px]">{row.studentCode ?? <span className="text-fg-faint">-</span>}</TD>
                <TD className="min-w-40">{row.name || <span className="text-fg-faint">-</span>}</TD>
                <TD className="hidden break-all md:table-cell">{row.email ?? <span className="text-fg-faint">-</span>}</TD>
                <TD className="min-w-56 text-[13px] leading-5">
                  <RowNotes row={row} updateExisting={updateExisting} />
                </TD>
              </TR>
            ))
          )}
        </TBody>
      </Table>
    </Card>
  );
}

function RowNotes({ row, updateExisting }: { row: RosterPreviewRow; updateExisting: boolean }) {
  const notes: Array<{ key: string; tone: 'danger' | 'warning' | 'muted'; text: string }> = [];
  if (row.message) notes.push({ key: 'message', tone: 'danger', text: row.message });
  for (const warning of row.warnings) notes.push({ key: `w-${warning}`, tone: 'warning', text: warning });
  if (row.changes?.name) notes.push({ key: 'name', tone: 'muted', text: `Name: ${row.changes.name[0]} to ${row.changes.name[1]}` });
  if (row.changes?.email) {
    notes.push({ key: 'email', tone: 'muted', text: `Email: ${row.changes.email[0] ?? 'none'} to ${row.changes.email[1] ?? 'none'}` });
  }
  if (row.status === 'update' && !updateExisting) notes.push({ key: 'off', tone: 'muted', text: 'Not changed because updates are off.' });
  if (notes.length === 0) return <span className="text-fg-faint">-</span>;
  return (
    <ul className="flex flex-col gap-0.5">
      {notes.map((note) => (
        <li key={note.key} className={note.tone === 'danger' ? 'text-danger' : note.tone === 'warning' ? 'text-warning' : 'text-fg-muted'}>
          {note.text}
        </li>
      ))}
    </ul>
  );
}
