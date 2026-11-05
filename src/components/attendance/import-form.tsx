'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useAction } from '@/components/ui/use-action';
import { formatDateShort, isISODate } from '@/lib/dates';
import { routes } from '@/lib/routes';
import { MAX_IMPORT_CELLS, MAX_IMPORT_COLUMNS } from '@/lib/validation/attendance';
import { importAttendance } from '@/server/actions/attendance';
import {
  findTargetSession,
  MAX_LABEL_LENGTH,
  planImport,
  summarizeList,
  tallyCells,
  type ImportPlan,
  type PlanColumn,
  type PlanStudent,
  type SessionLite,
} from './import-plan';
import type { StatusOption } from './types';

const SAMPLE = 'Sl\tID\tName\tLec-1 (04/10)\tLec-2 (06/10)\n1\t24309999\tTest Student\t1\t0';

export type ImportFormProps = {
  courseId: string;
  students: PlanStudent[];
  sessions: SessionLite[];
  records: Array<{ sessionId: string; enrollmentId: string; statusKey: string }>;
  statuses: StatusOption[];
  semesterYear: number;
};

type ColumnEdit = { include?: boolean; date?: string; label?: string };
type Overwrite = 'keep' | 'replace';

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function ImportForm({ courseId, students, sessions, records, statuses, semesterYear }: ImportFormProps) {
  const router = useRouter();
  const [text, setText] = useState('');
  const [edits, setEdits] = useState<Record<number, ColumnEdit>>({});
  const [overwrite, setOverwrite] = useState<Overwrite>('keep');

  const apply = useAction(importAttendance, {
    successMessage: (data) => `Imported ${plural(data.written, 'mark', 'marks')} into ${plural(data.created + data.reused, 'class', 'classes')}.`,
    onSuccess: () => router.push(routes.attendanceGrid(courseId)),
  });

  const result = useMemo(
    () => (text.trim() === '' ? null : planImport(text, { students, statuses, semesterYear })),
    [text, students, statuses, semesterYear],
  );
  const existing = useMemo(
    () => new Map(records.map((record) => [`${record.sessionId}:${record.enrollmentId}`, record.statusKey])),
    [records],
  );

  function changeText(next: string) {
    setText(next);
    setEdits({});
  }

  function edit(index: number, change: ColumnEdit) {
    setEdits((current) => ({ ...current, [index]: { ...current[index], ...change } }));
  }

  const plan = result?.ok ? result.plan : null;
  const rows = useMemo(() => {
    if (!plan) return [];
    return plan.columns.map((column) => {
      const change = edits[column.index];
      const include = change?.include ?? true;
      const date = change?.date ?? column.date ?? '';
      const label = change?.label ?? column.label;
      const dateValid = isISODate(date);
      const labelValid = label.trim() !== '' && label.trim().length <= MAX_LABEL_LENGTH;
      const target = dateValid ? findTargetSession(sessions, date, label.trim()) : null;
      return { column, include, date, label, dateValid, labelValid, target, tally: tallyCells(column.cells, target?.id ?? null, existing) };
    });
  }, [plan, edits, sessions, existing]);

  const chosen = rows.filter((row) => row.include);
  const replace = overwrite === 'replace';
  const totals = chosen.reduce(
    (sum, row) => ({
      cells: sum.cells + row.column.cells.length,
      fresh: sum.fresh + row.tally.fresh,
      same: sum.same + row.tally.same,
      different: sum.different + row.tally.different,
      created: sum.created + (row.target === null ? 1 : 0),
    }),
    { cells: 0, fresh: 0, same: 0, different: 0, created: 0 },
  );
  const writeCount = totals.fresh + (replace ? totals.different : 0);
  const hasExisting = totals.same + totals.different > 0;

  const unknownInChosen = chosen.flatMap((row) => row.column.unknownCodes);
  const missingDate = chosen.filter((row) => !row.dateValid).length;
  const badLabel = chosen.filter((row) => !row.labelValid).length;
  const tooMany = chosen.length > MAX_IMPORT_COLUMNS || totals.cells > MAX_IMPORT_CELLS;
  const blocker =
    chosen.length === 0
      ? 'Tick at least one class.'
      : unknownInChosen.length > 0
        ? 'Fix the unknown codes first.'
        : missingDate > 0
          ? `Enter a date for ${plural(missingDate, 'class', 'classes')}.`
          : badLabel > 0
            ? `Enter a label of ${MAX_LABEL_LENGTH} characters or fewer.`
            : tooMany
              ? `Import ${MAX_IMPORT_COLUMNS} classes and ${MAX_IMPORT_CELLS} marks or fewer at a time.`
              : writeCount === 0 && totals.created === 0
                ? 'Nothing new to import.'
                : null;

  async function runImport() {
    if (blocker !== null) return;
    await apply.run({
      courseId,
      overwrite: replace,
      columns: chosen.map((row) => ({
        sessionId: row.target?.id ?? null,
        date: row.date,
        label: row.label.trim(),
        cells: row.column.cells,
      })),
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <Card title="Paste from your sheet" description="Step 1. Nothing is saved until you import.">
        <Field
          label="Pasted block"
          hint="Copy the block starting at the header row, and include the student ID column. Columns like name and total are ignored."
        >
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
        {result && !result.ok ? (
          <p role="alert" className="mt-3 text-sm font-medium text-danger">
            {result.error}
          </p>
        ) : null}
      </Card>

      {plan ? (
        <Card
          title="Preview"
          description={`Step 2. ${plural(plan.matchedStudents, 'student', 'students')} matched, ${plural(plan.columns.length, 'class', 'classes')} found.`}
          padding="none"
          footer={
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className={blocker === null ? 'text-sm text-fg-muted' : 'text-sm text-warning'}>
                {blocker ?? importSummary(totals.created, chosen.length - totals.created, totals.different, replace)}
              </p>
              <Button onClick={() => void runImport()} loading={apply.pending} disabled={blocker !== null}>
                Import {plural(writeCount, 'mark', 'marks')}
              </Button>
            </div>
          }
        >
          <Warnings plan={plan} courseId={courseId} />
          {hasExisting ? (
            <div className="flex flex-col gap-2 border-t border-line px-4 py-3 sm:px-5">
              <p className="text-sm font-medium text-fg">Marks already in the portal</p>
              <SegmentedControl<Overwrite>
                size="sm"
                aria-label="Marks already in the portal"
                value={overwrite}
                onChange={setOverwrite}
                options={[
                  { value: 'keep', label: 'Keep marks already in the portal' },
                  { value: 'replace', label: 'Replace them with the sheet' },
                ]}
              />
              <p className="text-[13px] text-fg-muted">
                {totals.different === 0
                  ? 'The marks already in the portal match the sheet.'
                  : replace
                    ? `${plural(totals.different, 'mark', 'marks')} will be replaced.`
                    : `${plural(totals.different, 'mark differs', 'marks differ')} from the sheet and will be kept.`}
              </p>
            </div>
          ) : null}
          <Table containerClassName="border-t border-line">
            <THead>
              <TR>
                <TH className="w-10">
                  <span className="sr-only">Include</span>
                </TH>
                <TH>Sheet header</TH>
                <TH>Date</TH>
                <TH>Label</TH>
                <TH>What happens</TH>
                <TH className="text-right">Marks</TH>
              </TR>
            </THead>
            <TBody>
              {rows.map((row) => (
                <TR key={row.column.index} className={row.include ? undefined : 'opacity-60'}>
                  <TD>
                    <Checkbox
                      aria-label={`Include ${row.column.header}`}
                      checked={row.include}
                      onChange={(event) => edit(row.column.index, { include: event.target.checked })}
                    />
                  </TD>
                  <TD className="max-w-48 text-[13px] leading-5 break-words text-fg-muted">{row.column.header}</TD>
                  <TD>
                    <Input
                      type="date"
                      aria-label={`Date for ${row.column.header}`}
                      aria-invalid={row.include && !row.dateValid ? true : undefined}
                      value={row.date}
                      onChange={(event) => edit(row.column.index, { date: event.target.value })}
                      className="w-40"
                    />
                  </TD>
                  <TD>
                    <Input
                      aria-label={`Label for ${row.column.header}`}
                      aria-invalid={row.include && !row.labelValid ? true : undefined}
                      value={row.label}
                      maxLength={MAX_LABEL_LENGTH}
                      onChange={(event) => edit(row.column.index, { label: event.target.value })}
                      className="w-32"
                    />
                  </TD>
                  <TD className="min-w-44 text-[13px] leading-5">
                    <ColumnOutcome row={row} replace={replace} />
                  </TD>
                  <TD className="tnum text-right whitespace-nowrap">{row.column.cells.length}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
      ) : null}
    </div>
  );
}

function importSummary(created: number, reused: number, different: number, replace: boolean): string {
  const parts: string[] = [];
  if (created > 0) parts.push(plural(created, 'new class', 'new classes'));
  if (reused > 0) parts.push(`${plural(reused, 'existing class', 'existing classes')} updated`);
  if (replace && different > 0) parts.push(`${plural(different, 'mark', 'marks')} replaced`);
  return `Ready: ${parts.join(', ')}.`;
}

type Row = {
  column: PlanColumn;
  include: boolean;
  dateValid: boolean;
  target: SessionLite | null;
  tally: { fresh: number; same: number; different: number };
};

function ColumnOutcome({ row, replace }: { row: Row; replace: boolean }) {
  const { column, tally, target } = row;
  const marked = tally.same + tally.different;
  return (
    <div className="flex flex-col gap-0.5">
      {!row.dateValid ? (
        <span className="font-medium text-danger">Enter a date</span>
      ) : target === null ? (
        <span className="font-medium text-fg">New class</span>
      ) : (
        <span className="font-medium text-fg">
          Adds to {target.label}, {formatDateShort(target.date)}
        </span>
      )}
      {marked > 0 ? (
        <span className="text-fg-muted">
          {plural(marked, 'mark', 'marks')} already in the portal
          {tally.different > 0 ? (replace ? `, ${tally.different} replaced` : `, ${tally.different} kept`) : ''}
        </span>
      ) : null}
      {column.unknownCodes.length > 0 ? (
        <span className="text-danger">Unknown codes: {summarizeList(column.unknownCodes)}</span>
      ) : null}
    </div>
  );
}

function Warnings({ plan, courseId }: { plan: ImportPlan; courseId: string }) {
  const items: Array<{ key: string; tone: 'danger' | 'warning' | 'muted'; node: ReactNode }> = [];
  if (plan.unknownCodes.length > 0) {
    items.push({
      key: 'unknown',
      tone: 'danger',
      node: (
        <>
          Unknown codes: {summarizeList(plan.unknownCodes)}. The import is blocked until they are fixed. Add the code in{' '}
          <Link href={routes.courseSettings(courseId)} className="font-medium underline">
            course Settings
          </Link>{' '}
          or fix the sheet, or untick the class.
        </>
      ),
    });
  }
  if (plan.unmatchedIds.length > 0) {
    items.push({
      key: 'unmatched',
      tone: 'warning',
      node: `${plural(plan.unmatchedIds.length, 'ID is', 'IDs are')} not in this course and skipped: ${summarizeList(plan.unmatchedIds)}.`,
    });
  }
  if (plan.duplicateIds.length > 0) {
    items.push({
      key: 'duplicate',
      tone: 'warning',
      node: `Duplicate ${plan.duplicateIds.length === 1 ? 'ID' : 'IDs'}, the last row is used: ${summarizeList(plan.duplicateIds)}.`,
    });
  }
  if (plan.skippedEmpty.length > 0) {
    items.push({
      key: 'empty',
      tone: 'muted',
      node: (
        <>
          <Badge tone="neutral">No marks, skipped</Badge> {summarizeList(plan.skippedEmpty)}
        </>
      ),
    });
  }
  if (items.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1.5 px-4 pt-4 pb-4 text-sm sm:px-5">
      {items.map((item) => (
        <li key={item.key} className={item.tone === 'danger' ? 'text-danger' : item.tone === 'warning' ? 'text-warning' : 'text-fg-muted'}>
          {item.node}
        </li>
      ))}
    </ul>
  );
}
