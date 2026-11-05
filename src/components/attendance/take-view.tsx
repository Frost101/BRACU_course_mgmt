'use client';

import { ArrowLeft, CheckCheck, ChevronLeft, ChevronRight, Pencil } from 'lucide-react';
import Link from 'next/link';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { iconButtonClasses } from '@/components/ui/button-styles';
import { IconButton } from '@/components/ui/icon-button';
import { SaveStatus } from '@/components/ui/save-status';
import { SearchInput } from '@/components/ui/search-input';
import { StatusChip } from '@/components/ui/status-chip';
import { Switch } from '@/components/ui/switch';
import { useAutosaveQueue } from '@/components/ui/use-autosave-queue';
import { formatDateLong } from '@/lib/dates';
import { routes } from '@/lib/routes';
import { saveAttendanceBatch } from '@/server/actions/attendance';
import { cn } from '@/components/ui/cn';
import { matchesStudent, splitStudentCode, typeCode } from './keys';
import { SessionDialog } from './session-dialog';
import type { RosterStudent, StatusOption } from './types';

const TYPE_RESET_MS = 800;

function isCellValue(raw: unknown): raw is string | null {
  return raw === null || typeof raw === 'string';
}

type RowProps = {
  student: RosterStudent;
  current: string | undefined;
  statuses: StatusOption[];
  stacked: boolean;
  readOnly: boolean;
  onSet: (enrollmentId: string, key: string | null) => void;
};

const StudentRow = memo(function StudentRow({ student, current, statuses, stacked, readOnly, onSet }: RowProps) {
  const { head, tail } = splitStudentCode(student.code);
  const active = statuses.find((s) => s.key === current);
  return (
    <li
      data-row={student.enrollmentId}
      tabIndex={-1}
      style={active ? { boxShadow: `inset 3px 0 0 ${active.color}` } : undefined}
      className={cn(
        'scroll-mt-44 gap-x-3 gap-y-2 px-3 py-2.5 outline-none transition-colors duration-100 sm:px-4',
        'flex focus:bg-primary-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
        stacked ? 'flex-col sm:flex-row sm:items-center' : 'items-center',
      )}
    >
      <div className="min-w-0 flex-1">
        <p className="text-[15px] leading-5 font-medium text-fg">{student.name}</p>
        <p className="tnum mt-0.5 font-mono text-[13px] leading-4 text-fg-muted">
          {head}
          <span className="font-semibold text-fg">{tail}</span>
        </p>
      </div>
      <div role="group" aria-label={`Status for ${student.name}`} className={cn('flex shrink-0 gap-1', stacked && 'justify-between sm:justify-end')}>
        {statuses.map((status) => {
          const selected = status.key === current;
          return (
            <button
              key={status.key}
              type="button"
              disabled={readOnly}
              aria-pressed={selected}
              aria-label={`${status.label}, ${student.name}`}
              title={status.label}
              onClick={() => onSet(student.enrollmentId, selected ? null : status.key)}
              className="flex size-11 items-center justify-center rounded-xl transition-transform duration-100 active:scale-95 disabled:cursor-default"
            >
              <StatusChip
                code={status.code}
                color={status.color}
                size="lg"
                variant={selected ? 'solid' : 'soft'}
                className={cn('text-base', !selected && !readOnly && 'opacity-90')}
              />
            </button>
          );
        })}
      </div>
    </li>
  );
});

export function TakeView({
  courseId,
  session,
  prevHref,
  nextHref,
  students,
  initial,
  statuses,
  presentKey,
  readOnly,
}: {
  courseId: string;
  session: { id: string; label: string; date: string; topic: string | null };
  prevHref: string | null;
  nextHref: string | null;
  students: RosterStudent[];
  initial: Record<string, string>;
  statuses: StatusOption[];
  presentKey: string;
  readOnly: boolean;
}) {
  const [marks, setMarks] = useState<Record<string, string>>(initial);
  const [query, setQuery] = useState('');
  const [unmarkedOnly, setUnmarkedOnly] = useState(false);
  const [editing, setEditing] = useState(false);
  const typed = useRef<{ buffer: string; timer: number | undefined }>({ buffer: '', timer: undefined });

  const queue = useAutosaveQueue<string | null>({
    save: (batch) =>
      saveAttendanceBatch({
        courseId,
        changes: batch.map((entry) => ({ sessionId: session.id, enrollmentId: entry.key, statusKey: entry.value })),
      }),
    delayMs: 600,
    storageKey: `att:${session.id}`,
    isValue: isCellValue,
  });
  const { set: queueSet, restored } = queue;

  // Edits that never reached the server before a reload come back from storage.
  useEffect(() => {
    if (restored.length === 0) return;
    const known = new Set(students.map((s) => s.enrollmentId));
    setMarks((current) => {
      const next = { ...current };
      for (const entry of restored) {
        if (!known.has(entry.key)) continue;
        if (entry.value === null) delete next[entry.key];
        else next[entry.key] = entry.value;
      }
      return next;
    });
  }, [restored, students]);

  const apply = useCallback(
    (enrollmentId: string, key: string | null) => {
      setMarks((current) => {
        const next = { ...current };
        if (key === null) delete next[enrollmentId];
        else next[enrollmentId] = key;
        return next;
      });
      queueSet(enrollmentId, key);
    },
    [queueSet],
  );

  const counts = useMemo(() => {
    const byKey: Record<string, number> = {};
    let marked = 0;
    for (const student of students) {
      const key = marks[student.enrollmentId];
      if (key === undefined) continue;
      marked += 1;
      byKey[key] = (byKey[key] ?? 0) + 1;
    }
    return { byKey, unmarked: students.length - marked };
  }, [marks, students]);

  function markAllPresent() {
    const open = students.filter((s) => marks[s.enrollmentId] === undefined);
    if (open.length === 0) return;
    setMarks((current) => {
      const next = { ...current };
      for (const student of open) next[student.enrollmentId] = presentKey;
      return next;
    });
    for (const student of open) queueSet(student.enrollmentId, presentKey);
  }

  const visible = students.filter(
    (student) => matchesStudent(student, query) && (!unmarkedOnly || marks[student.enrollmentId] === undefined),
  );

  function onKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    if (!(event.target instanceof HTMLElement)) return;
    const row = event.target.closest<HTMLElement>('[data-row]');
    const enrollmentId = row?.dataset.row;
    if (!row || !enrollmentId) return;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const sibling = event.key === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling;
      if (sibling instanceof HTMLElement) sibling.focus();
      return;
    }
    if (readOnly) return;
    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      apply(enrollmentId, null);
      return;
    }
    if (event.key.length !== 1 || event.key === ' ' || event.ctrlKey || event.metaKey || event.altKey) return;

    const result = typeCode({ statuses }, typed.current.buffer, event.key);
    window.clearTimeout(typed.current.timer);
    typed.current.buffer = result.buffer;
    if (result.buffer !== '') {
      typed.current.timer = window.setTimeout(() => {
        typed.current.buffer = '';
      }, TYPE_RESET_MS);
    }
    if (!result.status) return;
    event.preventDefault();
    const next = row.nextElementSibling;
    apply(enrollmentId, result.status.key);
    if (next instanceof HTMLElement) next.focus();
  }

  const stacked = statuses.length > 4;
  const navButton = iconButtonClasses('ghost', 'md');

  return (
    <div className="flex flex-col gap-4">
      <div className="sticky top-14 z-20 -mx-4 border-b border-line bg-canvas px-4 pt-2 pb-2.5 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="flex items-center gap-1">
          <Link href={routes.attendance(courseId)} aria-label="Back to classes" title="Back to classes" className={cn(navButton, '-ml-2 shrink-0')}>
            <ArrowLeft aria-hidden="true" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg leading-6 font-semibold tracking-tight text-fg">{session.label}</h1>
            <p className="tnum truncate text-[13px] leading-4 text-fg-muted">{formatDateLong(session.date)}</p>
          </div>
          {readOnly ? null : (
            <IconButton label="Edit class" icon={<Pencil aria-hidden="true" />} onClick={() => setEditing(true)} />
          )}
          {prevHref ? (
            <Link href={prevHref} aria-label="Previous class" title="Previous class" className={navButton}>
              <ChevronLeft aria-hidden="true" />
            </Link>
          ) : (
            <span aria-hidden="true" className={cn(navButton, 'opacity-40')}>
              <ChevronLeft />
            </span>
          )}
          {nextHref ? (
            <Link href={nextHref} aria-label="Next class" title="Next class" className={cn(navButton, '-mr-2')}>
              <ChevronRight aria-hidden="true" />
            </Link>
          ) : (
            <span aria-hidden="true" className={cn(navButton, '-mr-2 opacity-40')}>
              <ChevronRight />
            </span>
          )}
        </div>
        <div className="mt-2 flex items-center gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-x-auto py-0.5" aria-label="Counts">
            {statuses.map((status) => (
              <span key={status.key} title={`${status.label}: ${counts.byKey[status.key] ?? 0}`} className="inline-flex shrink-0 items-center gap-1">
                <StatusChip code={status.code} color={status.color} size="sm" />
                <span className="tnum min-w-4 text-[13px] font-semibold text-fg">{counts.byKey[status.key] ?? 0}</span>
              </span>
            ))}
            {counts.unmarked === 0 ? (
              <Badge tone="accent" className="shrink-0">
                All marked
              </Badge>
            ) : (
              <Badge tone="neutral" className="shrink-0">
                Unmarked <span className="tnum font-semibold text-fg">{counts.unmarked}</span>
              </Badge>
            )}
          </div>
          {readOnly ? null : <SaveStatus status={queue.status} pendingCount={queue.pendingCount} onRetry={() => void queue.retry()} className="shrink-0" />}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search name or ID"
            aria-label="Search students by name or ID"
            className="sm:max-w-xs sm:flex-1"
          />
          <div className="flex items-center justify-between gap-3 sm:ml-auto sm:justify-end">
            <Switch checked={unmarkedOnly} onChange={setUnmarkedOnly} label="Unmarked only" />
            {readOnly ? null : (
              <Button variant="accent" onClick={markAllPresent} disabled={counts.unmarked === 0}>
                <CheckCheck aria-hidden="true" />
                Mark all present
              </Button>
            )}
          </div>
        </div>
        <p className="hidden text-[13px] text-fg-muted md:block">
          Arrow keys move between students, typing a code sets it ({statuses.map((s) => `${s.code} ${s.label.toLowerCase()}`).join(', ')}), Backspace clears.
        </p>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-canvas-subtle px-4 py-10 text-center text-sm text-fg-muted">
          {students.length === 0
            ? 'No active students in this course.'
            : unmarkedOnly && query.trim() === ''
              ? 'Everyone is marked.'
              : 'No students match.'}
        </div>
      ) : (
        <ul
          onKeyDown={onKeyDown}
          aria-label="Students"
          className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-sm"
        >
          {visible.map((student) => (
            <StudentRow
              key={student.enrollmentId}
              student={student}
              current={marks[student.enrollmentId]}
              statuses={statuses}
              stacked={stacked}
              readOnly={readOnly}
              onSet={apply}
            />
          ))}
        </ul>
      )}
      {editing ? (
        <SessionDialog
          courseId={courseId}
          draft={{ id: session.id, date: session.date, label: session.label, topic: session.topic ?? '' }}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </div>
  );
}
