'use client';

import { CalendarDays, CalendarRange, Download, ListChecks, Plus, Table2, Upload } from 'lucide-react';
import { useMemo, useOptimistic, useState, startTransition } from 'react';
import { cn } from '@/components/ui/cn';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { useConfirm } from '@/components/ui/confirm';
import { EmptyState } from '@/components/ui/empty-state';
import { Menu, type MenuItem } from '@/components/ui/menu';
import { PageHeader } from '@/components/ui/page-header';
import { Stat } from '@/components/ui/stat';
import { Switch } from '@/components/ui/switch';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { useAction } from '@/components/ui/use-action';
import { weekdayOf, formatDateShort } from '@/lib/dates';
import { fmt, fmtPercent } from '@/lib/format';
import { routes } from '@/lib/routes';
import { deleteSession, setSessionCounts } from '@/server/actions/attendance';
import { suggestLecLabel, WEEKDAY_NAMES, type LabelledSession } from './schedule';
import { ScheduleDialog } from './schedule-dialog';
import { SessionDialog, type SessionDraft } from './session-dialog';
import type { SessionRow } from './types';

export type SessionStats = {
  held: number;
  planned: number;
  average: number | null;
  below: number;
  threshold: number;
  activeCount: number;
};

/** Opens a link the way a plain anchor would: downloads stay on the page, print opens a tab. */
function openLink(href: string, mode: 'download' | 'tab') {
  const anchor = document.createElement('a');
  anchor.href = href;
  if (mode === 'download') anchor.download = '';
  else {
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
  }
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

function exportItems(courseId: string): MenuItem[] {
  const link = (kind: 'report' | 'upload', format: 'csv' | 'xlsx') => () =>
    openLink(routes.apiAttendanceExport(courseId, { kind, format }), 'download');
  return [
    { label: 'Report (CSV)', onSelect: link('report', 'csv') },
    { label: 'Report (XLSX)', onSelect: link('report', 'xlsx') },
    { label: 'University upload (XLSX)', onSelect: link('upload', 'xlsx') },
    { label: 'Print', onSelect: () => openLink(routes.printAttendance(courseId), 'tab') },
  ];
}

export function SessionsView({
  courseId,
  today,
  readOnly,
  suggestedCount,
  sessions,
  stats,
}: {
  courseId: string;
  today: string;
  readOnly: boolean;
  suggestedCount: number;
  sessions: SessionRow[];
  stats: SessionStats;
}) {
  const [draft, setDraft] = useState<SessionDraft | null>(null);
  const [scheduling, setScheduling] = useState(false);
  const labelled = useMemo<LabelledSession[]>(
    () => sessions.map((s) => ({ id: s.id, date: s.date, label: s.label, position: s.position })),
    [sessions],
  );
  const suggestLabel = (date: string) => suggestLecLabel(labelled, date);

  function openNewClass() {
    setDraft({ id: null, date: today, label: suggestLabel(today), topic: '' });
  }

  const exportEntries = exportItems(courseId);
  const importHref = routes.attendanceImport(courseId);
  // Phone: at most three buttons (Take attendance, New class, More). From sm up the main actions show.
  const moreItems: MenuItem[] = readOnly
    ? exportEntries
    : [
        { label: 'Generate schedule', icon: <CalendarRange />, onSelect: () => setScheduling(true) },
        { label: 'Import from sheet', icon: <Upload />, href: importHref },
        ...exportEntries,
      ];

  const actions = (
    <>
      {readOnly ? null : (
        <>
          <ButtonLink variant="primary" href={routes.attendanceTake(courseId)}>
            <ListChecks aria-hidden="true" />
            Take attendance
          </ButtonLink>
          <Button variant="secondary" onClick={openNewClass}>
            <Plus aria-hidden="true" />
            New class
          </Button>
          <div className="hidden items-center gap-2 sm:flex">
            <Button variant="secondary" onClick={() => setScheduling(true)}>
              <CalendarRange aria-hidden="true" />
              Generate schedule
            </Button>
            <ButtonLink variant="secondary" href={importHref}>
              <Upload aria-hidden="true" />
              Import from sheet
            </ButtonLink>
          </div>
        </>
      )}
      <div className="hidden sm:flex">
        <Menu
          label="Export attendance"
          align="end"
          trigger={
            <>
              <Download aria-hidden="true" />
              Export
            </>
          }
          items={exportEntries}
        />
      </div>
      <div className="flex sm:hidden">
        <Menu label="More actions" align="end" items={moreItems} iconVariant="secondary" iconSize="md" />
      </div>
    </>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Attendance" description="Classes, who came, and who is close to the limit." actions={actions} />

      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        <Stat
          label="Classes held"
          value={stats.held}
          hint={stats.planned > 0 ? `of ${stats.planned} planned` : 'None planned yet'}
          tone="primary"
        />
        <Stat
          label="Class average"
          value={stats.average === null ? '-' : fmtPercent(stats.average)}
          hint={stats.activeCount > 0 ? `${stats.activeCount} active students` : 'No students'}
          tone="accent"
        />
        <Stat
          label="Below threshold"
          value={stats.below}
          hint={`under ${fmt(stats.threshold)}%`}
          tone={stats.below > 0 ? 'danger' : 'neutral'}
        />
      </div>

      <section aria-labelledby="classes-heading" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="classes-heading" className="text-base font-semibold text-fg">
            Classes
            <span className="tnum ml-2 text-sm font-normal text-fg-muted">{sessions.length}</span>
          </h2>
          <ButtonLink variant="ghost" size="sm" href={routes.attendanceGrid(courseId)}>
            <Table2 aria-hidden="true" />
            Open grid
          </ButtonLink>
        </div>

        {sessions.length === 0 ? (
          <EmptyState
            icon={<CalendarDays />}
            title="No classes yet"
            description={
              readOnly
                ? 'This course has no classes.'
                : 'Add one class, generate the semester from the weekdays you meet, or import attendance from your old sheet.'
            }
            action={
              readOnly ? undefined : (
                <>
                  <Button onClick={openNewClass}>
                    <Plus aria-hidden="true" />
                    New class
                  </Button>
                  <Button variant="secondary" onClick={() => setScheduling(true)}>
                    <CalendarRange aria-hidden="true" />
                    Generate schedule
                  </Button>
                  <ButtonLink variant="secondary" href={importHref}>
                    <Upload aria-hidden="true" />
                    Import from sheet
                  </ButtonLink>
                </>
              )
            }
          />
        ) : (
          <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
            <SessionsTable
              courseId={courseId}
              today={today}
              readOnly={readOnly}
              sessions={sessions}
              onEdit={(row) => setDraft({ id: row.id, date: row.date, label: row.label, topic: row.topic ?? '' })}
            />
          </div>
        )}
      </section>

      {draft ? (
        <SessionDialog
          courseId={courseId}
          draft={draft}
          onClose={() => setDraft(null)}
          suggestLabel={draft.id === null ? suggestLabel : undefined}
        />
      ) : null}
      {scheduling ? (
        <ScheduleDialog
          courseId={courseId}
          today={today}
          existing={labelled}
          suggestedCount={suggestedCount}
          onClose={() => setScheduling(false)}
        />
      ) : null}
    </div>
  );
}

function SessionsTable({
  courseId,
  today,
  readOnly,
  sessions,
  onEdit,
}: {
  courseId: string;
  today: string;
  readOnly: boolean;
  sessions: SessionRow[];
  onEdit: (row: SessionRow) => void;
}) {
  const confirm = useConfirm();
  const remove = useAction(deleteSession);
  const setCounts = useAction(setSessionCounts);
  const [rows, setOptimistic] = useOptimistic(sessions, (current, change: { id: string; counts: boolean }) =>
    current.map((row) => (row.id === change.id ? { ...row, counts: change.counts } : row)),
  );

  function toggleCounts(row: SessionRow, counts: boolean) {
    startTransition(async () => {
      setOptimistic({ id: row.id, counts });
      await setCounts.run({ courseId, sessionId: row.id, counts });
    });
  }

  async function askDelete(row: SessionRow) {
    const records = row.recordCount;
    const yes = await confirm({
      title: `Delete ${row.label}?`,
      body:
        records > 0
          ? `This also removes ${records} attendance ${records === 1 ? 'record' : 'records'}. It cannot be undone.`
          : 'This class has no attendance records.',
      confirmLabel: 'Delete class',
      tone: 'danger',
    });
    if (yes) await remove.run({ courseId, sessionId: row.id });
  }

  return (
    <Table>
      <THead>
        <TR>
          <TH>Date</TH>
          <TH>Class</TH>
          <TH className="hidden md:table-cell">Topic</TH>
          <TH className="text-right">Present</TH>
          <TH className="hidden sm:table-cell">Status</TH>
          <TH className="hidden sm:table-cell">Counts</TH>
          <TH className="w-12">
            <span className="sr-only">Actions</span>
          </TH>
        </TR>
      </THead>
      <TBody>
        {rows.map((row) => {
          const items: MenuItem[] = [
            { label: readOnly ? 'View attendance' : 'Take attendance', href: routes.attendanceTake(courseId, row.id) },
            ...(readOnly
              ? []
              : [
                  { label: 'Edit', onSelect: () => onEdit(row) },
                  { label: row.counts ? 'Do not count' : 'Count in attendance', onSelect: () => toggleCounts(row, !row.counts) },
                  { label: 'Delete', tone: 'danger' as const, onSelect: () => void askDelete(row) },
                ]),
          ];
          return (
            <TR key={row.id} className={cn(!row.counts && 'opacity-70', row.date === today && 'bg-primary-soft/40')}>
              <TD className="whitespace-nowrap">
                <span className="tnum font-medium">{formatDateShort(row.date)}</span>
                <span className="ml-1.5 hidden text-fg-muted sm:inline">{WEEKDAY_NAMES[weekdayOf(row.date)]}</span>
                {row.date === today ? (
                  <span className="ml-2 hidden sm:inline">
                    <Badge tone="primary">Today</Badge>
                  </span>
                ) : null}
              </TD>
              <TD>
                <span className="font-medium whitespace-nowrap">{row.label}</span>
                {row.counts ? null : <span className="block text-[13px] text-fg-muted sm:hidden">Not counted</span>}
                {row.topic ? <span className="mt-0.5 block max-w-24 truncate text-[13px] text-fg-muted md:hidden">{row.topic}</span> : null}
              </TD>
              <TD className="hidden max-w-80 truncate text-fg-muted md:table-cell">{row.topic ?? ''}</TD>
              <TD className="tnum text-right whitespace-nowrap">
                {row.marked > 0 ? (
                  <>
                    <span className="font-medium">{row.present}</span>
                    <span className="text-fg-muted"> / {row.marked}</span>
                  </>
                ) : (
                  <>
                    <span className="text-[13px] text-fg-muted sm:hidden">{row.date > today ? 'Upcoming' : 'Not marked'}</span>
                    <span className="hidden text-fg-faint sm:inline">-</span>
                  </>
                )}
              </TD>
              <TD className="hidden sm:table-cell">
                {row.held ? (
                  <Badge tone="accent" dot>
                    Held
                  </Badge>
                ) : row.date > today ? (
                  <Badge tone="neutral">Upcoming</Badge>
                ) : (
                  <Badge tone="warning">Not marked</Badge>
                )}
              </TD>
              <TD className="hidden sm:table-cell">
                <Switch
                  checked={row.counts}
                  disabled={readOnly}
                  aria-label={`${row.label} counts toward attendance`}
                  onChange={(checked) => toggleCounts(row, checked)}
                />
              </TD>
              <TD className="text-right">
                <Menu label={`Actions for ${row.label}`} items={items} />
              </TD>
            </TR>
          );
        })}
      </TBody>
    </Table>
  );
}
