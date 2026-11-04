'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type CSSProperties, type KeyboardEvent } from 'react';
import { BandBadge } from '@/components/ui/band-badge';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/components/ui/cn';
import { SaveStatus } from '@/components/ui/save-status';
import { SearchInput } from '@/components/ui/search-input';
import { StatusChip } from '@/components/ui/status-chip';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { useAutosaveQueue } from '@/components/ui/use-autosave-queue';
import { computeAttendance, statusByKey, type AttendanceConfig } from '@/lib/attendance';
import { formatDateShort } from '@/lib/dates';
import { fmt, fmtPercent } from '@/lib/format';
import { routes } from '@/lib/routes';
import { saveAttendanceBatch } from '@/server/actions/attendance';
import { cycleStatus, matchesStudent, typeCode } from './keys';
import { planGridPaste } from './paste';

export type GridStudent = { enrollmentId: string; code: string; name: string; withdrawn: boolean };
export type GridSession = { id: string; date: string; label: string; counts: boolean; position: number };

const TYPE_RESET_MS = 800;
// Widths of the summary columns, from the right edge. They add up to the offsets used for sticky positioning.
const SUMMARY = { remark: 112, percent: 64, total: 56, credit: 64 } as const;
const RIGHT = {
  remark: 0,
  percent: SUMMARY.remark,
  total: SUMMARY.remark + SUMMARY.percent,
  credit: SUMMARY.remark + SUMMARY.percent + SUMMARY.total,
} as const;

/** Sticky right offset, applied only from the lg breakpoint (see the lg:right-(--r) classes). */
const rightVar = (px: number) => ({ '--r': `${px}px` }) as CSSProperties;

const TINT = 'bg-[color-mix(in_srgb,var(--danger-soft)_70%,var(--surface))]';

function isCellValue(raw: unknown): raw is string | null {
  return raw === null || typeof raw === 'string';
}

const cellKey = (sessionId: string, enrollmentId: string) => `${sessionId}:${enrollmentId}`;

export function GridView({
  courseId,
  students,
  sessions,
  initial,
  config,
  readOnly,
}: {
  courseId: string;
  students: GridStudent[];
  sessions: GridSession[];
  initial: Record<string, string>;
  config: AttendanceConfig;
  readOnly: boolean;
}) {
  const toast = useToast();
  const [cells, setCells] = useState<Record<string, string>>(initial);
  const [showWithdrawn, setShowWithdrawn] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState<{ r: number; c: number }>({ r: 0, c: 0 });
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const typed = useRef<{ buffer: string; timer: number | undefined }>({ buffer: '', timer: undefined });

  const queue = useAutosaveQueue<string | null>({
    save: (batch) =>
      saveAttendanceBatch({
        courseId,
        changes: batch.flatMap((entry) => {
          const [sessionId, enrollmentId] = entry.key.split(':');
          return sessionId && enrollmentId ? [{ sessionId, enrollmentId, statusKey: entry.value }] : [];
        }),
      }),
    delayMs: 600,
    storageKey: `attgrid:${courseId}`,
    isValue: isCellValue,
  });
  const { set: queueSet, restored } = queue;

  useEffect(() => {
    if (restored.length === 0) return;
    const known = new Set(students.flatMap((s) => sessions.map((x) => cellKey(x.id, s.enrollmentId))));
    setCells((current) => {
      const next = { ...current };
      for (const entry of restored) {
        if (!known.has(entry.key)) continue;
        if (entry.value === null) delete next[entry.key];
        else next[entry.key] = entry.value;
      }
      return next;
    });
  }, [restored, students, sessions]);

  const computed = useMemo(
    () =>
      computeAttendance({
        sessions,
        records: Object.entries(cells).flatMap(([key, statusKey]) => {
          const [sessionId, enrollmentId] = key.split(':');
          return sessionId && enrollmentId ? [{ sessionId, enrollmentId, statusKey }] : [];
        }),
        enrollments: students.map((s) => ({ id: s.enrollmentId, status: s.withdrawn ? ('withdrawn' as const) : ('active' as const) })),
        config,
      }),
    [cells, sessions, students, config],
  );
  const held = useMemo(() => new Set(computed.heldSessionIds), [computed.heldSessionIds]);

  const withdrawnCount = students.filter((s) => s.withdrawn).length;
  const rows = students.filter((s) => (showWithdrawn || !s.withdrawn) && matchesStudent(s, query));

  const setCell = useCallback(
    (sessionId: string, enrollmentId: string, key: string | null) => {
      const id = cellKey(sessionId, enrollmentId);
      setCells((current) => {
        const next = { ...current };
        if (key === null) delete next[id];
        else next[id] = key;
        return next;
      });
      queueSet(id, key);
    },
    [queueSet],
  );

  function cellAt(r: number, c: number) {
    const student = rows[r];
    const session = sessions[c];
    return student && session ? { student, session } : null;
  }

  function focusCell(r: number, c: number) {
    const row = Math.max(0, Math.min(rows.length - 1, r));
    const col = Math.max(0, Math.min(sessions.length - 1, c));
    bodyRef.current?.querySelector<HTMLElement>(`[data-cell="${row}:${col}"]`)?.focus();
  }

  function coordsOf(target: EventTarget): { r: number; c: number } | null {
    if (!(target instanceof HTMLElement)) return null;
    const raw = target.closest<HTMLElement>('[data-cell]')?.dataset.cell;
    if (!raw) return null;
    const [r, c] = raw.split(':').map(Number);
    return r === undefined || c === undefined || Number.isNaN(r) || Number.isNaN(c) ? null : { r, c };
  }

  function onKeyDown(event: KeyboardEvent<HTMLTableSectionElement>) {
    const at = coordsOf(event.target);
    if (!at) return;
    const moves: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      focusCell(at.r + move[0], at.c + move[1]);
      return;
    }
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      focusCell(at.r, event.key === 'Home' ? 0 : sessions.length - 1);
      return;
    }
    const target = cellAt(at.r, at.c);
    if (readOnly || !target) return;
    const id = cellKey(target.session.id, target.student.enrollmentId);

    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      setCell(target.session.id, target.student.enrollmentId, null);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setCell(target.session.id, target.student.enrollmentId, cycleStatus(config, cells[id] ?? null));
      return;
    }
    if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return;
    const result = typeCode(config, typed.current.buffer, event.key);
    window.clearTimeout(typed.current.timer);
    typed.current.buffer = result.buffer;
    if (result.buffer !== '') {
      typed.current.timer = window.setTimeout(() => {
        typed.current.buffer = '';
      }, TYPE_RESET_MS);
    }
    if (!result.status) return;
    event.preventDefault();
    setCell(target.session.id, target.student.enrollmentId, result.status.key);
  }

  function onPaste(event: ClipboardEvent<HTMLTableSectionElement>) {
    if (readOnly) return;
    const start = coordsOf(event.target) ?? active;
    event.preventDefault();
    const plan = planGridPaste({
      text: event.clipboardData.getData('text'),
      startRow: start.r,
      startCol: start.c,
      rowCount: rows.length,
      colCount: sessions.length,
      config,
    });
    if (!plan.ok) {
      toast.error(plan.error);
      return;
    }
    for (const item of plan.cells) {
      const target = cellAt(item.row, item.col);
      if (target) setCell(target.session.id, target.student.enrollmentId, item.statusKey);
    }
    toast.info(plan.clipped ? `Pasted ${plan.cells.length} cells. The rest did not fit.` : `Pasted ${plan.cells.length} cells.`);
  }

  if (sessions.length === 0) return null;

  const stickyHead = 'sticky top-0 border-b border-line bg-canvas-subtle';
  const activeRow = Math.min(active.r, Math.max(rows.length - 1, 0));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search name or ID"
          aria-label="Search students by name or ID"
          className="w-full sm:w-64"
        />
        {withdrawnCount > 0 ? (
          <Switch checked={showWithdrawn} onChange={setShowWithdrawn} label={`Show withdrawn (${withdrawnCount})`} />
        ) : null}
        {readOnly ? null : (
          <SaveStatus status={queue.status} pendingCount={queue.pendingCount} onRetry={() => void queue.retry()} className="sm:ml-auto" />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <ul className="flex flex-wrap items-center gap-1.5" aria-label="Codes">
          {config.statuses.map((status) => (
            <li key={status.key}>
              <StatusChip code={status.code} label={status.label} color={status.color} size="sm" />
            </li>
          ))}
        </ul>
        {readOnly ? null : (
          <p className="hidden text-[13px] text-fg-muted md:block">
            Click a cell to cycle. Type a code to set it, Backspace to clear. Paste a block from a sheet.
          </p>
        )}
      </div>

      <div className="relative max-h-[calc(100dvh-9rem)] min-h-64 overflow-auto rounded-xl border border-line bg-surface shadow-sm">
        <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th scope="col" className={cn(stickyHead, 'left-0 z-20 hidden h-12 w-24 min-w-24 px-3 text-left text-xs font-semibold tracking-wide text-fg-muted uppercase sm:table-cell')}>
                ID
              </th>
              <th
                scope="col"
                className={cn(
                  stickyHead,
                  'left-0 z-20 h-12 min-w-36 border-r px-3 text-left text-xs font-semibold tracking-wide text-fg-muted uppercase sm:left-24 sm:min-w-52',
                )}
              >
                Name
              </th>
              {sessions.map((session) => (
                <th key={session.id} scope="col" className={cn(stickyHead, 'z-10 h-12 min-w-14 px-1 text-center font-normal', !held.has(session.id) && 'opacity-50')}>
                  {readOnly ? (
                    <span className="block text-xs font-semibold text-fg">{session.label}</span>
                  ) : (
                    <Link
                      href={routes.attendanceTake(courseId, session.id)}
                      className="block rounded-md text-xs font-semibold text-fg hover:text-primary-ink"
                      title={`Take attendance for ${session.label}`}
                    >
                      {session.label}
                    </Link>
                  )}
                  <span className="tnum block text-[11px] leading-4 text-fg-muted">{formatDateShort(session.date)}</span>
                </th>
              ))}
              {(
                [
                  ['credit', 'Credit', 'text-right'],
                  ['total', 'Of', 'text-right'],
                  ['percent', '%', 'text-right'],
                  ['remark', 'Remark', 'text-left'],
                ] as const
              ).map(([key, label, align]) => (
                <th
                  key={key}
                  scope="col"
                  style={{ ...rightVar(RIGHT[key]), width: SUMMARY[key], minWidth: SUMMARY[key] }}
                  className={cn(
                    stickyHead,
                    'z-10 h-12 px-3 text-xs font-semibold tracking-wide text-fg-muted uppercase lg:right-(--r) lg:z-20',
                    align,
                    key === 'credit' && 'border-l',
                  )}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody ref={bodyRef} onKeyDown={onKeyDown} onPaste={onPaste}>
            {rows.map((student, r) => {
              const summary = computed.students[student.enrollmentId];
              const low = !student.withdrawn && summary?.belowThreshold === true;
              const solid = low ? TINT : 'bg-surface';
              const edge = 'border-b border-line';
              return (
                <tr key={student.enrollmentId} className={cn(student.withdrawn && 'opacity-60')}>
                  <td className={cn(edge, solid, 'sticky left-0 z-[5] hidden w-24 min-w-24 px-3 font-mono text-[13px] text-fg-muted sm:table-cell')}>
                    {student.code}
                  </td>
                  <td className={cn(edge, solid, 'sticky left-0 z-[5] min-w-36 border-r border-r-line px-3 py-1.5 sm:left-24 sm:min-w-52')}>
                    <div className="flex items-center gap-2">
                      <span className="max-w-40 truncate font-medium text-fg sm:max-w-52">{student.name}</span>
                      {student.withdrawn ? <Badge tone="neutral">Withdrawn</Badge> : null}
                    </div>
                    <span className="tnum block font-mono text-[11px] leading-4 text-fg-muted sm:hidden">
                      {student.code}
                      {summary?.percent != null ? ` · ${fmtPercent(summary.percent)}` : ''}
                    </span>
                  </td>
                  {sessions.map((session, c) => {
                    const key = cells[cellKey(session.id, student.enrollmentId)];
                    const status = key === undefined ? null : statusByKey(config, key);
                    const label = status ? status.label : key === undefined ? 'not marked' : key;
                    const isActive = activeRow === r && active.c === c;
                    return (
                      <td
                        key={session.id}
                        data-cell={`${r}:${c}`}
                        tabIndex={isActive ? 0 : -1}
                        aria-label={`${student.name}, ${session.label}: ${label}`}
                        onFocus={() => setActive({ r, c })}
                        onClick={() => {
                          if (!readOnly) setCell(session.id, student.enrollmentId, cycleStatus(config, key ?? null));
                        }}
                        className={cn(
                          edge,
                          low && TINT,
                          'h-10 p-0 text-center outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
                          readOnly ? 'cursor-default' : 'cursor-pointer hover:bg-surface-2',
                        )}
                      >
                        {status ? (
                          <StatusChip code={status.code} color={status.color} size="sm" />
                        ) : key !== undefined ? (
                          <span className="font-mono text-xs text-fg-muted">{key}</span>
                        ) : null}
                      </td>
                    );
                  })}
                  <td style={rightVar(RIGHT.credit)} className={cn(edge, solid, 'tnum border-l border-l-line px-3 text-right lg:sticky lg:right-(--r) lg:z-[5]')}>
                    {summary ? fmt(summary.credit) : ''}
                  </td>
                  <td style={rightVar(RIGHT.total)} className={cn(edge, solid, 'tnum px-3 text-right text-fg-muted lg:sticky lg:right-(--r) lg:z-[5]')}>
                    {summary ? summary.denominator : ''}
                  </td>
                  <td style={rightVar(RIGHT.percent)} className={cn(edge, solid, 'tnum px-3 text-right font-semibold lg:sticky lg:right-(--r) lg:z-[5]', low ? 'text-danger' : 'text-fg')}>
                    {summary?.percent != null ? fmtPercent(summary.percent) : <span className="font-normal text-fg-faint">-</span>}
                  </td>
                  <td style={rightVar(RIGHT.remark)} className={cn(edge, solid, 'px-3 lg:sticky lg:right-(--r) lg:z-[5]')}>
                    {summary?.band ? <BandBadge tone={summary.band.tone} label={summary.band.label} /> : null}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={sessions.length + 6} className="px-4 py-10 text-center text-sm text-fg-muted">
                  No students match.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
