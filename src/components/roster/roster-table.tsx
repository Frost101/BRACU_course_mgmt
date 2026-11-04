'use client';

import { Download, UserRoundX, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useConfirm } from '@/components/ui/confirm';
import { cn } from '@/components/ui/cn';
import { downloadBlob } from '@/components/ui/download-blob';
import { EmptyState } from '@/components/ui/empty-state';
import { Menu, type MenuItem } from '@/components/ui/menu';
import { SearchInput } from '@/components/ui/search-input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SortHeader } from '@/components/ui/sort-header';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { useAction } from '@/components/ui/use-action';
import { useTableSort, type SortValue } from '@/components/ui/use-table-sort';
import { routes } from '@/lib/routes';
import { issueCredentialsBatch, removeEnrollment, setEnrollmentStatus } from '@/server/actions/roster';
import type { RosterRow } from '@/server/queries/roster';
import { MAX_CREDENTIAL_CHUNK } from '@/lib/validation/roster';
import { chunkList, credentialsCsv, type CredentialRow } from './credentials-csv';
import { EnrollmentStatusBadge } from './enrollment-status-badge';
import { ResetPasswordDialog } from './reset-password-dialog';
import { EditStudentDialog } from './student-dialogs';

type SortKey = 'serial' | 'code' | 'name';
type StatusFilter = 'all' | 'active' | 'withdrawn';

const ACCESSORS: Readonly<Record<SortKey, (row: RosterRow) => SortValue>> = {
  serial: (row) => row.serial,
  code: (row) => row.studentCode,
  name: (row) => row.name,
};

const REMOVE_HINT = 'Has marks or attendance. Mark withdrawn instead.';

export type RosterTableProps = {
  courseId: string;
  rows: RosterRow[];
  /** Owner: shows the Portal column and the row menu. */
  canManage: boolean;
  /** canManage and the course is not archived. */
  canEdit: boolean;
  emailReady: boolean;
  /** For the credentials file name, for example CSE220-1-Fall-2026. */
  fileStem: string;
};

function matches(row: RosterRow, query: string): boolean {
  if (query === '') return true;
  return (
    row.name.toLowerCase().includes(query) ||
    row.studentCode.toLowerCase().includes(query) ||
    (row.email ?? '').toLowerCase().includes(query)
  );
}

export function RosterTable({ courseId, rows, canManage, canEdit, emailReady, fileStem }: RosterTableProps) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState<RosterRow | null>(null);
  const [resetting, setResetting] = useState<RosterRow | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const setStatus = useAction(setEnrollmentStatus);
  const remove = useAction(removeEnrollment, { successMessage: 'Student removed from this course.' });
  const credentials = useAction(issueCredentialsBatch);

  const counts = useMemo(() => {
    const active = rows.filter((row) => row.status === 'active').length;
    return { all: rows.length, active, withdrawn: rows.length - active };
  }, [rows]);

  const needle = query.trim().toLowerCase();
  const visible = useMemo(
    () => rows.filter((row) => (filter === 'all' || row.status === filter) && matches(row, needle)),
    [rows, filter, needle],
  );
  const { rows: sorted, sort, onSort } = useTableSort(visible, ACCESSORS, { key: 'serial', direction: 'asc' });

  const selectedVisible = useMemo(() => sorted.filter((row) => selected.has(row.enrollmentId)), [sorted, selected]);
  const allSelected = sorted.length > 0 && selectedVisible.length === sorted.length;
  const someSelected = selectedVisible.length > 0 && !allSelected;

  function toggle(id: string, on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function toggleAll(on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      for (const row of sorted) {
        if (on) next.add(row.enrollmentId);
        else next.delete(row.enrollmentId);
      }
      return next;
    });
  }

  async function changeStatus(targets: RosterRow[], status: 'active' | 'withdrawn') {
    const first = targets[0];
    if (!first) return;
    const single = targets.length === 1;
    const subject = single ? first.name : `${targets.length} students`;
    const confirmed = await confirm(
      status === 'withdrawn'
        ? {
            title: `Mark ${subject} as withdrawn?`,
            body: 'Marks and attendance are kept. Withdrawn students are left out of class figures. You can mark them active again.',
            confirmLabel: 'Mark withdrawn',
          }
        : {
            title: `Mark ${subject} as active?`,
            body: 'They count in class figures again.',
            confirmLabel: 'Mark active',
          },
    );
    if (!confirmed) return;
    const result = await setStatus.run({ courseId, enrollmentIds: targets.map((row) => row.enrollmentId), status });
    if (result.ok && !single) setSelected(new Set());
  }

  async function removeRow(row: RosterRow) {
    const confirmed = await confirm({
      title: `Remove ${row.name} from this course?`,
      body: `${row.name} (${row.studentCode}) has no marks, attendance, adjustments or integrity cases here. The student record stays, so you can add them again later.`,
      confirmLabel: 'Remove',
      tone: 'danger',
    });
    if (confirmed) await remove.run({ courseId, enrollmentId: row.enrollmentId });
  }

  async function downloadCredentials() {
    const targets = selectedVisible;
    if (targets.length === 0) return;
    const confirmed = await confirm({
      title: `Download credentials for ${targets.length} ${targets.length === 1 ? 'student' : 'students'}?`,
      body: 'New passwords replace the old ones. Students will need the new ones to sign in.',
      confirmLabel: 'Download',
    });
    if (!confirmed) return;

    const issued: CredentialRow[] = [];
    const parts = chunkList(targets, MAX_CREDENTIAL_CHUNK);
    let failed = false;
    for (const part of parts) {
      setProgress(`Issuing passwords: ${issued.length} of ${targets.length}`);
      const result = await credentials.run({ courseId, enrollmentIds: part.map((row) => row.enrollmentId) });
      if (!result.ok) {
        failed = true;
        break;
      }
      issued.push(...result.data.rows);
    }
    setProgress(null);

    if (issued.length > 0) {
      downloadBlob(`${fileStem}-credentials.csv`, credentialsCsv(issued), 'text/csv;charset=utf-8');
      if (failed) {
        toast.info(`Stopped after ${issued.length} of ${targets.length}. The file has the passwords issued so far.`);
      } else {
        toast.success(`Credentials file saved for ${issued.length} ${issued.length === 1 ? 'student' : 'students'}.`);
        setSelected(new Set());
      }
    }
    router.refresh();
  }

  function menuFor(row: RosterRow): MenuItem[] {
    const items: MenuItem[] = [];
    if (canEdit) {
      items.push({ label: 'Edit', onSelect: () => setEditing(row) });
      items.push(
        row.status === 'active'
          ? { label: 'Mark withdrawn', onSelect: () => void changeStatus([row], 'withdrawn') }
          : { label: 'Mark active', onSelect: () => void changeStatus([row], 'active') },
      );
      items.push({ label: 'Reset password', onSelect: () => setResetting(row) });
    }
    items.push({ label: 'View as student', href: routes.preview(courseId, row.enrollmentId) });
    if (canEdit) {
      if (row.hasData) {
        items.push({ label: 'Remove from course', disabled: true, tone: 'danger', onSelect: () => undefined });
        items.push({ label: REMOVE_HINT, disabled: true, onSelect: () => undefined });
      } else {
        items.push({ label: 'Remove from course', tone: 'danger', onSelect: () => void removeRow(row) });
      }
    }
    return items;
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<Users />}
        title="No students yet"
        description={canEdit ? 'Paste a class list from Excel or Google Sheets, or add students one at a time.' : 'Students appear here once the teacher adds them.'}
      />
    );
  }

  const columnCount = 5 + (canEdit ? 1 : 0) + (canManage ? 2 : 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search name, ID or email"
          aria-label="Search students"
          className="min-w-0 flex-1 basis-60 sm:max-w-sm"
        />
        <SegmentedControl<StatusFilter>
          aria-label="Filter by status"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `All ${counts.all}` },
            { value: 'active', label: `Active ${counts.active}` },
            { value: 'withdrawn', label: `Withdrawn ${counts.withdrawn}` },
          ]}
        />
      </div>

      {canEdit && selectedVisible.length > 0 ? (
        <div
          role="region"
          aria-label="Selected students"
          className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-primary/30 bg-primary-soft px-4 py-2.5"
        >
          <p className="text-sm font-medium text-primary-ink">{selectedVisible.length} selected</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => void downloadCredentials()} loading={credentials.pending}>
              <Download aria-hidden="true" />
              Download credentials
            </Button>
            <Button size="sm" variant="secondary" onClick={() => void changeStatus(selectedVisible, 'withdrawn')} loading={setStatus.pending}>
              <UserRoundX aria-hidden="true" />
              Mark withdrawn
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
          </div>
          {progress ? (
            <p role="status" className="text-sm text-primary-ink">
              {progress}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
        <Table>
          <THead>
            <TR>
              {canEdit ? (
                <TH className="w-10">
                  <Checkbox
                    aria-label="Select all students shown"
                    checked={allSelected}
                    ref={(element) => {
                      if (element) element.indeterminate = someSelected;
                    }}
                    onChange={(event) => toggleAll(event.target.checked)}
                  />
                </TH>
              ) : null}
              <SortHeader label="Sl" sortKey="serial" sort={sort} onSort={onSort} className="hidden md:table-cell" />
              <SortHeader label="ID" sortKey="code" sort={sort} onSort={onSort} className="hidden md:table-cell" />
              <SortHeader label="Name" sortKey="name" sort={sort} onSort={onSort} />
              <TH className="hidden md:table-cell">Email</TH>
              <TH>Status</TH>
              {canManage ? <TH className="hidden lg:table-cell">Portal</TH> : null}
              {canManage ? (
                <TH className="w-12">
                  <span className="sr-only">Actions</span>
                </TH>
              ) : null}
            </TR>
          </THead>
          <TBody>
            {sorted.length === 0 ? (
              <TR>
                <TD colSpan={columnCount} className="py-10 text-center text-fg-muted">
                  No students match.
                </TD>
              </TR>
            ) : (
              sorted.map((row) => {
                const muted = row.status === 'withdrawn';
                return (
                  <TR key={row.enrollmentId} className={cn(muted && '[&>td]:text-fg-muted')}>
                    {canEdit ? (
                      <TD className="w-10">
                        <Checkbox
                          aria-label={`Select ${row.name}`}
                          checked={selected.has(row.enrollmentId)}
                          onChange={(event) => toggle(row.enrollmentId, event.target.checked)}
                        />
                      </TD>
                    ) : null}
                    <TD className="tnum hidden w-14 text-fg-muted md:table-cell">{row.serial ?? <span className="text-fg-faint">-</span>}</TD>
                    <TD className="hidden font-mono text-[13px] md:table-cell">{row.studentCode}</TD>
                    <TD className="min-w-44">
                      <Link
                        href={routes.student(courseId, row.enrollmentId)}
                        className={cn('font-medium hover:underline', muted ? 'text-fg-muted' : 'text-fg')}
                      >
                        {row.name}
                      </Link>
                      <div className="font-mono text-[13px] text-fg-muted md:hidden">{row.studentCode}</div>
                      {row.email ? <div className="text-[13px] break-all text-fg-muted md:hidden">{row.email}</div> : null}
                    </TD>
                    <TD className="hidden break-all md:table-cell">
                      {row.email ?? <span className="text-fg-faint">-</span>}
                    </TD>
                    <TD>
                      <EnrollmentStatusBadge status={row.status} />
                    </TD>
                    {canManage ? (
                      <TD className="hidden lg:table-cell">
                        <PortalCell portal={row.portal} />
                      </TD>
                    ) : null}
                    {canManage ? (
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

      {editing ? <EditStudentDialog key={editing.enrollmentId} courseId={courseId} student={editing} onClose={() => setEditing(null)} /> : null}
      {resetting ? (
        <ResetPasswordDialog
          key={resetting.enrollmentId}
          courseId={courseId}
          student={resetting}
          emailReady={emailReady}
          onClose={() => setResetting(null)}
        />
      ) : null}
    </div>
  );
}

function PortalCell({ portal }: { portal: RosterRow['portal'] }) {
  if (portal === null || !portal.passwordSet) return <span className="text-fg-muted">Not set</span>;
  return (
    <div className="leading-5">
      <div className="font-medium">Set</div>
      <div className="text-[13px] text-fg-muted">{portal.lastSignIn ? `Last sign in ${portal.lastSignIn}` : 'Never signed in'}</div>
    </div>
  );
}
