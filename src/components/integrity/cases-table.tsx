'use client';

import { ExternalLink, ShieldCheck } from 'lucide-react';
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
import { fmtPercent, fmtSigned } from '@/lib/format';
import { FLAG_THRESHOLD, isHttpUrl, type CaseStatus } from '@/lib/validation/integrity';
import { deleteCase } from '@/server/actions/integrity';
import { CaseDialog, type ComponentOption, type ItemOption } from './case-dialogs';
import type { CaseRow } from './rows';
import { StatusBadge } from './status-badge';

type SortKey = 'name' | 'title' | 'similarity' | 'ai' | 'status';
type StatusFilter = 'all' | CaseStatus;

const ACCESSORS: Readonly<Record<SortKey, (row: CaseRow) => SortValue>> = {
  name: (row) => row.name,
  title: (row) => row.title,
  similarity: (row) => row.similarity,
  ai: (row) => row.aiPercent,
  status: (row) => row.status,
};

const ALL = 'all';
const NO_ITEM = 'none';

function hostOf(link: string): string {
  try {
    return new URL(link).hostname.replace(/^www\./, '');
  } catch {
    return 'Open report';
  }
}

function PercentCell({ value }: { value: number | null }) {
  if (value === null) return <span className="text-fg-faint">-</span>;
  return <span className={cn('tnum', value >= FLAG_THRESHOLD && 'font-semibold text-danger')}>{fmtPercent(value)}</span>;
}

export function CasesTable({
  courseId,
  rows,
  items,
  components,
  canEdit,
  canAdd,
}: {
  courseId: string;
  rows: CaseRow[];
  items: ItemOption[];
  components: ComponentOption[];
  canEdit: boolean;
  canAdd: boolean;
}) {
  const confirm = useConfirm();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [item, setItem] = useState(ALL);
  const [editing, setEditing] = useState<CaseRow | null>(null);
  const remove = useAction(deleteCase);

  const counts = useMemo(
    () => ({
      all: rows.length,
      open: rows.filter((row) => row.status === 'open').length,
      penalized: rows.filter((row) => row.status === 'penalized').length,
      cleared: rows.filter((row) => row.status === 'cleared').length,
    }),
    [rows],
  );
  const usedItems = useMemo(() => {
    const ids = new Set(rows.map((row) => row.itemId));
    return items.filter((entry) => ids.has(entry.id));
  }, [rows, items]);
  const hasTitleOnly = rows.some((row) => row.itemId === null);

  const needle = query.trim().toLowerCase();
  const visible = useMemo(
    () =>
      rows.filter((row) => {
        if (status !== 'all' && row.status !== status) return false;
        if (item === NO_ITEM ? row.itemId !== null : item !== ALL && row.itemId !== item) return false;
        if (needle === '') return true;
        return (
          row.name.toLowerCase().includes(needle) ||
          row.studentCode.toLowerCase().includes(needle) ||
          row.title.toLowerCase().includes(needle)
        );
      }),
    [rows, status, item, needle],
  );
  const { rows: sorted, sort, onSort } = useTableSort(visible, ACCESSORS);

  async function deleteRow(row: CaseRow) {
    const penalty = row.penaltyPoints !== null && row.status === 'penalized' && row.penaltyPoints > 0;
    const confirmed = await confirm({
      title: `Delete the case for ${row.name}?`,
      body: penalty
        ? `${row.title}. The penalty of ${fmtSigned(-(row.penaltyPoints ?? 0))} is removed from the student's grade too.`
        : `${row.title}. This cannot be undone.`,
      confirmLabel: 'Delete case',
      tone: 'danger',
    });
    if (confirmed) await remove.run({ courseId, caseId: row.id });
  }

  function menuFor(row: CaseRow): MenuItem[] {
    return [
      { label: 'Edit', onSelect: () => setEditing(row) },
      { label: 'Delete', tone: 'danger', onSelect: () => void deleteRow(row) },
    ];
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<ShieldCheck />}
        title="No cases yet"
        description={
          canAdd
            ? 'Add a case, or paste a similarity report from a spreadsheet.'
            : canEdit
              ? 'Add students on the Students page first.'
              : 'Cases appear here once they are added.'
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
          placeholder="Search name, ID or title"
          aria-label="Search cases"
          className="min-w-0 flex-1 basis-60 sm:max-w-sm"
        />
        <Select aria-label="Filter by item" value={item} onChange={(event) => setItem(event.target.value)} className="w-full sm:w-52">
          <option value={ALL}>All items</option>
          {usedItems.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
            </option>
          ))}
          {hasTitleOnly ? <option value={NO_ITEM}>Title only</option> : null}
        </Select>
        <SegmentedControl<StatusFilter>
          aria-label="Filter by status"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: `All ${counts.all}` },
            { value: 'open', label: `Open ${counts.open}` },
            { value: 'penalized', label: `Penalized ${counts.penalized}` },
            { value: 'cleared', label: `Cleared ${counts.cleared}` },
          ]}
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
        <Table>
          <THead>
            <TR>
              <SortHeader label="Student" sortKey="name" sort={sort} onSort={onSort} />
              <SortHeader label="Item or title" sortKey="title" sort={sort} onSort={onSort} className="hidden md:table-cell" />
              <SortHeader label="Similarity" sortKey="similarity" sort={sort} onSort={onSort} align="right" className="hidden sm:table-cell" />
              <SortHeader label="AI" sortKey="ai" sort={sort} onSort={onSort} align="right" className="hidden sm:table-cell" />
              <TH className="hidden lg:table-cell">Report</TH>
              <SortHeader label="Status" sortKey="status" sort={sort} onSort={onSort} />
              <TH className="hidden sm:table-cell text-right">Penalty</TH>
              {canEdit ? (
                <TH className="w-12">
                  <span className="sr-only">Actions</span>
                </TH>
              ) : null}
            </TR>
          </THead>
          <TBody>
            {sorted.length === 0 ? (
              <TR>
                <TD colSpan={canEdit ? 8 : 7} className="py-10 text-center text-fg-muted">
                  No cases match.
                </TD>
              </TR>
            ) : (
              sorted.map((row) => {
                const hasPenalty = row.status === 'penalized' && row.penaltyPoints !== null && row.penaltyPoints > 0;
                return (
                  <TR key={row.id} className={cn(row.withdrawn && '[&>td]:text-fg-muted')}>
                    <TD className="min-w-40">
                      <div className="font-medium">{row.name}</div>
                      <div className="font-mono text-[13px] text-fg-muted">{row.studentCode}</div>
                      <div className="mt-1 text-[13px] text-fg-muted md:hidden">{row.title}</div>
                      <div className="mt-1 flex gap-3 text-[13px] text-fg-muted sm:hidden">
                        <span>
                          Similarity <PercentCell value={row.similarity} />
                        </span>
                        <span>
                          AI <PercentCell value={row.aiPercent} />
                        </span>
                      </div>
                    </TD>
                    <TD className="hidden max-w-xs md:table-cell">
                      <div>{row.title}</div>
                      {row.itemName !== null && row.itemName !== row.title ? <div className="text-[13px] text-fg-muted">{row.itemName}</div> : null}
                      {row.note ? <div className="text-[13px] whitespace-pre-wrap text-fg-muted">{row.note}</div> : null}
                    </TD>
                    <TD className="hidden text-right sm:table-cell">
                      <PercentCell value={row.similarity} />
                    </TD>
                    <TD className="hidden text-right sm:table-cell">
                      <PercentCell value={row.aiPercent} />
                    </TD>
                    <TD className="hidden lg:table-cell">
                      {row.link !== null && isHttpUrl(row.link) ? (
                        <a
                          href={row.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-primary-ink hover:underline"
                        >
                          <span className="max-w-40 truncate">{hostOf(row.link)}</span>
                          <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
                          <span className="sr-only">(opens in a new tab)</span>
                        </a>
                      ) : (
                        <span className="text-fg-faint">-</span>
                      )}
                    </TD>
                    <TD>
                      <StatusBadge status={row.status} />
                      {hasPenalty ? (
                        <div className="mt-1 sm:hidden">
                          <Badge tone="danger">{fmtSigned(-(row.penaltyPoints ?? 0))}</Badge>
                        </div>
                      ) : null}
                    </TD>
                    <TD className="hidden text-right sm:table-cell">
                      {hasPenalty ? (
                        <>
                          <span className="tnum font-semibold text-danger">{fmtSigned(-(row.penaltyPoints ?? 0))}</span>
                          <div className="text-[13px] text-fg-muted">{row.penaltyTargetLabel}</div>
                        </>
                      ) : (
                        <span className="text-fg-faint">-</span>
                      )}
                    </TD>
                    {canEdit ? (
                      <TD className="w-12 text-right">
                        <Menu label={`Actions for ${row.name}`} items={menuFor(row)} />
                      </TD>
                    ) : null}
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

      {editing ? (
        <CaseDialog
          key={editing.id}
          mode="edit"
          courseId={courseId}
          items={items}
          components={components}
          entry={{
            id: editing.id,
            name: editing.name,
            studentCode: editing.studentCode,
            itemId: editing.itemId,
            title: editing.title,
            similarity: editing.similarity,
            aiPercent: editing.aiPercent,
            link: editing.link,
            status: editing.status,
            penaltyPoints: editing.penaltyPoints,
            penaltyComponentId: editing.penaltyComponentId,
            showToStudent: editing.showToStudent,
            note: editing.note,
          }}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}
