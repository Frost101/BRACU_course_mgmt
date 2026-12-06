'use client';

import { Scale } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/components/ui/cn';
import { useConfirm } from '@/components/ui/confirm';
import { EmptyState } from '@/components/ui/empty-state';
import { Menu, type MenuItem } from '@/components/ui/menu';
import { SearchInput } from '@/components/ui/search-input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Select } from '@/components/ui/select';
import { SortHeader } from '@/components/ui/sort-header';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { useAction } from '@/components/ui/use-action';
import { useTableSort, type SortValue } from '@/components/ui/use-table-sort';
import { fmtSigned } from '@/lib/format';
import { routes } from '@/lib/routes';
import { deleteAdjustment, setAdjustmentVisible } from '@/server/actions/adjustments';
import { EditAdjustmentDialog, type ComponentOption } from './adjustment-dialogs';
import type { AdjustmentRow, StudentBonusRow } from './rows';

type SortKey = 'name' | 'target' | 'points' | 'date';
type VisibilityFilter = 'all' | 'shown' | 'hidden';
type Mode = 'entries' | 'students';

const ACCESSORS: Readonly<Record<SortKey, (row: AdjustmentRow) => SortValue>> = {
  name: (row) => row.name,
  target: (row) => row.targetLabel,
  points: (row) => row.points,
  date: (row) => row.date,
};

const ALL = 'all';
const TOTAL = 'total';

export function PointsText({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn('tnum font-semibold', value > 0 ? 'text-accent-ink' : value < 0 ? 'text-danger' : 'text-fg-muted', className)}>{fmtSigned(value)}</span>
  );
}

export function AdjustmentsTable({
  courseId,
  rows,
  students,
  components,
  canEdit,
  canAdd,
}: {
  courseId: string;
  rows: AdjustmentRow[];
  students: StudentBonusRow[];
  components: ComponentOption[];
  canEdit: boolean;
  canAdd: boolean;
}) {
  const confirm = useConfirm();
  const [mode, setMode] = useState<Mode>('entries');
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState(ALL);
  const [visibility, setVisibility] = useState<VisibilityFilter>('all');
  const [editing, setEditing] = useState<AdjustmentRow | null>(null);
  const setVisible = useAction(setAdjustmentVisible);
  const remove = useAction(deleteAdjustment);

  const needle = query.trim().toLowerCase();
  const visibleRows = useMemo(
    () =>
      rows.filter((row) => {
        if (target === TOTAL ? row.componentId !== null : target !== ALL && row.componentId !== target) return false;
        if (visibility === 'shown' && !row.visible) return false;
        if (visibility === 'hidden' && row.visible) return false;
        if (needle === '') return true;
        return (
          row.name.toLowerCase().includes(needle) ||
          row.studentCode.toLowerCase().includes(needle) ||
          row.reason.toLowerCase().includes(needle)
        );
      }),
    [rows, target, visibility, needle],
  );
  const shownStudents = useMemo(
    () =>
      needle === ''
        ? students
        : students.filter((row) => row.name.toLowerCase().includes(needle) || row.studentCode.toLowerCase().includes(needle)),
    [students, needle],
  );
  const { rows: sorted, sort, onSort } = useTableSort(visibleRows, ACCESSORS, { key: 'date', direction: 'desc' });

  async function deleteRow(row: AdjustmentRow) {
    const confirmed = await confirm({
      title: `Delete ${fmtSigned(row.points)} for ${row.name}?`,
      body: `${row.reason} (${row.targetLabel}). The student's total changes right away.`,
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (confirmed) await remove.run({ courseId, adjustmentId: row.id });
  }

  function menuFor(row: AdjustmentRow): MenuItem[] {
    if (row.caseId !== null) return [{ label: 'Open integrity log', href: routes.integrity(courseId) }];
    if (!canEdit) return [];
    return [
      { label: 'Edit', onSelect: () => setEditing(row) },
      row.visible
        ? { label: 'Hide from student', onSelect: () => void setVisible.run({ courseId, adjustmentId: row.id, visible: false }) }
        : { label: 'Show to student', onSelect: () => void setVisible.run({ courseId, adjustmentId: row.id, visible: true }) },
      { label: 'Delete', tone: 'danger', onSelect: () => void deleteRow(row) },
    ];
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<Scale />}
        title="No bonus or penalty points yet"
        description={
          canAdd
            ? 'Add points for one or many students, or paste a list from a spreadsheet.'
            : canEdit
              ? 'Add students on the Students page first.'
              : 'Entries appear here once they are added.'
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder={mode === 'entries' ? 'Search name, ID or reason' : 'Search name or ID'}
          aria-label="Search"
          className="min-w-0 flex-1 basis-60 sm:max-w-sm"
        />
        <SegmentedControl<Mode>
          aria-label="View"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'entries', label: 'Entries' },
            { value: 'students', label: 'By student' },
          ]}
        />
        {mode === 'entries' ? (
          <>
        <Select aria-label="Filter by target" value={target} onChange={(event) => setTarget(event.target.value)} className="w-full sm:w-52">
          <option value={ALL}>All targets</option>
          <option value={TOTAL}>Course total</option>
          {components.map((component) => (
            <option key={component.id} value={component.id}>
              {component.name}
            </option>
          ))}
        </Select>
        <SegmentedControl<VisibilityFilter>
          aria-label="Filter by visibility"
          value={visibility}
          onChange={setVisibility}
          options={[
            { value: 'all', label: 'All' },
            { value: 'shown', label: 'Shown' },
            { value: 'hidden', label: 'Hidden' },
          ]}
        />
          </>
        ) : null}
      </div>

      {mode === 'students' ? (
        <>
          <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
            <Table>
              <THead>
                <TR>
                  <TH>Student</TH>
                  <TH className="text-right">Points</TH>
                  <TH className="text-right">On total</TH>
                  <TH className="hidden sm:table-cell">Breakdown</TH>
                  <TH className="hidden text-right md:table-cell">Entries</TH>
                </TR>
              </THead>
              <TBody>
                {shownStudents.length === 0 ? (
                  <TR>
                    <TD colSpan={5} className="py-10 text-center text-fg-muted">
                      No students match.
                    </TD>
                  </TR>
                ) : (
                  shownStudents.map((row) => (
                    <TR key={row.enrollmentId} className={cn(row.withdrawn && '[&>td]:text-fg-muted')}>
                      <TD className="min-w-44">
                        <div className="font-medium">{row.name}</div>
                        <div className="font-mono text-[13px] text-fg-muted">{row.studentCode}</div>
                        <div className="mt-1 text-[13px] text-fg-muted sm:hidden">{row.breakdown.join(', ')}</div>
                      </TD>
                      <TD className="text-right">
                        <PointsText value={row.points} />
                      </TD>
                      <TD className="text-right">
                        <PointsText value={row.effect} />
                      </TD>
                      <TD className="hidden text-fg-muted sm:table-cell">{row.breakdown.join(', ')}</TD>
                      <TD className="tnum hidden text-right text-fg-muted md:table-cell">{row.entries}</TD>
                    </TR>
                  ))
                )}
              </TBody>
            </Table>
          </div>
          <p className="text-[13px] text-fg-muted">
            {shownStudents.length} of {students.length} students. On total is what the points add after weighting. Hidden entries are included.
          </p>
        </>
      ) : (
        <>

      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
        <Table>
          <THead>
            <TR>
              <SortHeader label="Student" sortKey="name" sort={sort} onSort={onSort} />
              <SortHeader label="Points" sortKey="points" sort={sort} onSort={onSort} align="right" />
              <SortHeader label="Target" sortKey="target" sort={sort} onSort={onSort} className="hidden md:table-cell" />
              <TH className="hidden sm:table-cell">Reason</TH>
              <TH className="hidden lg:table-cell">Student sees</TH>
              <SortHeader label="Date" sortKey="date" sort={sort} onSort={onSort} className="hidden sm:table-cell" />
              <TH className="w-12">
                <span className="sr-only">Actions</span>
              </TH>
            </TR>
          </THead>
          <TBody>
            {sorted.length === 0 ? (
              <TR>
                <TD colSpan={7} className="py-10 text-center text-fg-muted">
                  No entries match.
                </TD>
              </TR>
            ) : (
              sorted.map((row) => {
                const items = menuFor(row);
                return (
                  <TR key={row.id} className={cn(row.withdrawn && '[&>td]:text-fg-muted')}>
                    <TD className="min-w-44">
                      <div className="font-medium">{row.name}</div>
                      <div className="font-mono text-[13px] text-fg-muted">{row.studentCode}</div>
                      <div className="tnum mt-1 text-[13px] text-fg-muted sm:hidden">{row.dateLabel}</div>
                      <div className="mt-1 text-[13px] text-fg-muted sm:hidden">
                        {row.targetLabel}: {row.reason}
                      </div>
                    </TD>
                    <TD className="text-right">
                      <PointsText value={row.points} />
                      {row.applied !== null ? (
                        <div className="tnum text-[13px] text-fg-muted">Applies as {fmtSigned(row.applied)}</div>
                      ) : null}
                    </TD>
                    <TD className="hidden md:table-cell">{row.targetLabel}</TD>
                    <TD className="hidden max-w-sm sm:table-cell">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="whitespace-pre-wrap">{row.reason}</span>
                        {row.caseId !== null ? <Badge tone="warning">From integrity</Badge> : null}
                      </div>
                    </TD>
                    <TD className="hidden lg:table-cell">
                      <Badge tone={row.visible ? 'accent' : 'neutral'} dot>
                        {row.visible ? 'Shown' : 'Hidden'}
                      </Badge>
                    </TD>
                    <TD className="tnum hidden whitespace-nowrap text-fg-muted sm:table-cell">{row.dateLabel}</TD>
                    <TD className="w-12 text-right">
                      {items.length > 0 ? <Menu label={`Actions for ${row.name}`} items={items} /> : null}
                    </TD>
                  </TR>
                );
              })
            )}
          </TBody>
        </Table>
      </div>
      <p className="text-[13px] text-fg-muted">
        Showing {sorted.length} of {rows.length}.
      </p>
        </>
      )}

      {editing ? (
        <EditAdjustmentDialog
          key={editing.id}
          courseId={courseId}
          adjustment={{
            id: editing.id,
            name: editing.name,
            studentCode: editing.studentCode,
            componentId: editing.componentId,
            points: editing.points,
            reason: editing.reason,
            date: editing.date,
            visible: editing.visible,
          }}
          components={components}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}
