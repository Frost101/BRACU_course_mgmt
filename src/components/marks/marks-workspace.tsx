'use client';

import { ClipboardPaste, Download, Eye, EyeOff, FileSpreadsheet, Mail, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from 'react';
import { matchesStudent } from '@/components/attendance/keys';
import { ruleSummary } from '@/components/assessments/rules';
import { buttonClasses } from '@/components/ui/button-styles';
import { useConfirm } from '@/components/ui/confirm';
import { EmptyState } from '@/components/ui/empty-state';
import { Menu, type MenuItem } from '@/components/ui/menu';
import { PageHeader } from '@/components/ui/page-header';
import { SaveStatus } from '@/components/ui/save-status';
import { SearchInput } from '@/components/ui/search-input';
import { Tabs } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { useAction } from '@/components/ui/use-action';
import { useAutosaveQueue } from '@/components/ui/use-autosave-queue';
import { fmt } from '@/lib/format';
import { computeComponentScore, computeStat, type GAdjustment, type GComponent, type GItem } from '@/lib/grading';
import { routes } from '@/lib/routes';
import type { FillBonusResult } from '@/lib/validation/marks';
import { saveMarksBatch, setItemPublishedFromGrid } from '@/server/actions/marks';
import { FillBonusDialog } from './fill-bonus-dialog';
import {
  cellKey,
  columnAverages,
  interpretCell,
  isNavKey,
  missingCount,
  moveCell,
  parsePastedBlock,
  planPaste,
  splitCellKey,
  type GridPos,
  type IdMarkMatch,
} from './grid-logic';
import { errorCount, gridReducer, initialGridState } from './grid-state';
import { GridFoot, GridHead, GridRow, type CellHandlers } from './marks-table';
import { PasteIdsDialog } from './paste-ids-dialog';
import type { GridItem, MarksWorkspaceProps } from './types';

const SAVE_DELAY_MS = 800;
const SERVER_CHUNK = 5000;
const NO_ADJUSTMENTS: GAdjustment[] = [];

function isStoredValue(raw: unknown): raw is number | null {
  return raw === null || typeof raw === 'number';
}

type Original = { enrollmentId: string; itemId: string; value: number | null };

export function MarksWorkspace(props: MarksWorkspaceProps) {
  const { courseId, components, component, items, students, adjustments, canManage, readOnly, attendance } = props;
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();

  const [state, dispatch] = useReducer(gridReducer, props.marks, initialGridState);
  const [published, setPublished] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(items.map((item) => [item.id, item.published])),
  );
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pasteFor, setPasteFor] = useState<GridItem | null>(null);
  const [fillFor, setFillFor] = useState<GridItem | null>(null);
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const lastCol = useRef(0);

  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });

  const activeStudents = useMemo(() => students.filter((student) => !student.withdrawn), [students]);
  const activeIds = useMemo(() => activeStudents.map((student) => student.enrollmentId), [activeStudents]);
  // The search narrows the rows. Editing, moving and pasting work on the rows that are shown.
  const shownStudents = useMemo(
    () => students.filter((student) => matchesStudent({ name: student.name, code: student.studentCode }, query)),
    [students, query],
  );
  const shownActive = useMemo(() => shownStudents.filter((student) => !student.withdrawn), [shownStudents]);
  const positionOf = useMemo(() => new Map(students.map((student, index) => [student.enrollmentId, index + 1])), [students]);
  const itemById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const editable = !readOnly;

  // ---- Saving ----

  const save = useCallback(
    async (batch: Array<{ key: string; value: number | null }>) => {
      const changes: Array<{ itemId: string; enrollmentId: string; score: number | null }> = [];
      for (const entry of batch) {
        const cell = splitCellKey(entry.key);
        if (cell) changes.push({ ...cell, score: entry.value });
      }
      try {
        // Called directly, not through useAction: a failed autosave shows in SaveStatus and retries,
        // so a toast per retry would only add noise.
        for (let start = 0; start < changes.length; start += SERVER_CHUNK) {
          const result = await saveMarksBatch({ courseId, changes: changes.slice(start, start + SERVER_CHUNK) });
          if (!result.ok) {
            setSaveError(result.error);
            return { ok: false };
          }
          if (result.data.failed.length > 0) {
            dispatch({
              type: 'fail',
              failures: result.data.failed.map((failure) => ({
                enrollmentId: failure.enrollmentId,
                itemId: failure.itemId,
                error: failure.error,
              })),
            });
            toast.error(
              `${result.data.failed.length} ${result.data.failed.length === 1 ? 'mark was' : 'marks were'} not saved. ${result.data.failed[0]?.error ?? ''}`.trim(),
            );
          }
        }
        setSaveError(null);
        return { ok: true };
      } catch {
        setSaveError('The connection failed.');
        return { ok: false };
      }
    },
    [courseId, toast],
  );

  const queue = useAutosaveQueue<number | null>({
    save,
    delayMs: SAVE_DELAY_MS,
    storageKey: `marks:${component.id}`,
    isValue: isStoredValue,
  });
  const { set: queueSet, restored } = queue;

  // Edits that were typed but not saved before the last reload come back into the grid.
  useEffect(() => {
    if (restored.length === 0) return;
    const cells: Array<{ enrollmentId: string; itemId: string; value: number | null }> = [];
    for (const entry of restored) {
      const cell = splitCellKey(entry.key);
      if (cell && itemById.has(cell.itemId) && activeIds.includes(cell.enrollmentId))
        cells.push({ ...cell, value: entry.value });
    }
    if (cells.length > 0) dispatch({ type: 'apply', cells });
  }, [restored, itemById, activeIds]);

  // ---- Editing ----

  const inputs = useRef(new Map<string, HTMLInputElement>());
  const original = useRef<Original | null>(null);
  const dims = useMemo(
    () => ({ rows: shownActive.length, cols: items.length }),
    [shownActive.length, items.length],
  );

  const register = useCallback((row: number, col: number, element: HTMLInputElement | null) => {
    const key = `${row}:${col}`;
    if (element) inputs.current.set(key, element);
    else inputs.current.delete(key);
  }, []);

  const commit = useCallback(
    (enrollmentId: string, itemId: string, value: number | null) => {
      const current = stateRef.current.marks[enrollmentId]?.[itemId] ?? null;
      if (current !== value) queueSet(cellKey(itemId, enrollmentId), value);
    },
    [queueSet],
  );

  const onFocusCell = useCallback((enrollmentId: string, item: GridItem) => {
    lastCol.current = Math.max(0, items.findIndex((entry) => entry.id === item.id));
    original.current = {
      enrollmentId,
      itemId: item.id,
      value: stateRef.current.marks[enrollmentId]?.[item.id] ?? null,
    };
  }, [items]);

  const onBlurCell = useCallback((enrollmentId: string, itemId: string) => {
    dispatch({ type: 'blur', enrollmentId, itemId });
  }, []);

  const onChangeCell = useCallback(
    (enrollmentId: string, item: GridItem, text: string) => {
      const parsed = interpretCell(text, item.maxMarks);
      if (parsed.ok) {
        commit(enrollmentId, item.id, parsed.value);
        dispatch({ type: 'edit', enrollmentId, itemId: item.id, text, value: parsed.value, error: null });
      } else {
        dispatch({ type: 'edit', enrollmentId, itemId: item.id, text, value: 'keep', error: parsed.error });
      }
    },
    [commit],
  );

  const focusCell = useCallback((pos: GridPos | null) => {
    if (pos) inputs.current.get(`${pos.row}:${pos.col}`)?.focus();
  }, []);

  const onKeyCell = useCallback(
    (event: KeyboardEvent<HTMLInputElement>, pos: GridPos, enrollmentId: string, item: GridItem) => {
      if (event.nativeEvent.isComposing) return;
      if (event.key === 'Escape') {
        const saved = original.current;
        if (!saved || saved.enrollmentId !== enrollmentId || saved.itemId !== item.id) return;
        event.preventDefault();
        commit(enrollmentId, item.id, saved.value);
        dispatch({ type: 'apply', cells: [{ enrollmentId, itemId: item.id, value: saved.value }] });
        return;
      }
      if (event.key === 'Enter' && !event.shiftKey && query !== '' && pos.row >= dims.rows - 1) {
        // Searching one student at a time: back to the search box, ready for the next ID.
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
        return;
      }
      if (!isNavKey(event.key)) return;
      const input = event.currentTarget;
      if (event.key === 'ArrowLeft' && input.selectionStart !== 0) return;
      if (event.key === 'ArrowRight' && input.selectionEnd !== input.value.length) return;
      event.preventDefault();
      focusCell(moveCell(pos, event.key, dims, event.shiftKey));
    },
    [commit, dims, focusCell, query],
  );

  const applyCells = useCallback(
    (cells: Array<{ row: number; col: number; value: number | null }>) => {
      const resolved: Array<{ enrollmentId: string; itemId: string; value: number | null }> = [];
      for (const cell of cells) {
        const student = shownActive[cell.row];
        const item = items[cell.col];
        if (student && item) resolved.push({ enrollmentId: student.enrollmentId, itemId: item.id, value: cell.value });
      }
      for (const cell of resolved) commit(cell.enrollmentId, cell.itemId, cell.value);
      dispatch({ type: 'apply', cells: resolved });
    },
    [shownActive, items, commit],
  );

  const onPasteCell = useCallback(
    (event: ClipboardEvent<HTMLInputElement>, pos: GridPos) => {
      const block = parsePastedBlock(event.clipboardData.getData('text'));
      if (!block) return;
      event.preventDefault();
      const plan = planPaste({
        block,
        start: pos,
        rowCount: shownActive.length,
        columns: items.map((item) => ({ name: item.name, max: item.maxMarks })),
        rowLabels: shownActive.map((student) => student.name),
      });
      if (!plan.ok) {
        toast.error(plan.error);
        return;
      }
      applyCells(plan.cells);
      if (plan.skippedRows > 0 || plan.skippedCols > 0) {
        toast.info('Part of the pasted block did not fit in the grid and was left out.');
      }
    },
    [shownActive, items, applyCells, toast],
  );

  const handlers = useMemo<CellHandlers>(
    () => ({ register, onFocusCell, onBlurCell, onChangeCell, onKeyCell, onPasteCell }),
    [register, onFocusCell, onBlurCell, onChangeCell, onKeyCell, onPasteCell],
  );

  // ---- Paste ID and marks, fill from attendance, publish ----

  function applyIdMatches(matches: IdMarkMatch[]) {
    const cells = matches.map((match) => ({
      enrollmentId: match.enrollmentId,
      itemId: pasteFor?.id ?? '',
      value: match.value,
    }));
    for (const cell of cells) commit(cell.enrollmentId, cell.itemId, cell.value);
    dispatch({ type: 'apply', cells });
  }

  function applyFilled(result: FillBonusResult) {
    if (!fillFor) return;
    dispatch({
      type: 'apply',
      cells: result.cells.map((cell) => ({ enrollmentId: cell.enrollmentId, itemId: fillFor.id, value: cell.score })),
    });
    router.refresh();
  }

  const publish = useAction(setItemPublishedFromGrid);

  const publishRun = publish.run;
  const togglePublished = useCallback(
    async (item: GridItem) => {
      const next = !published[item.id];
      if (next && item.kind === 'regular') {
        const missing = missingCount(item.id, activeIds, stateRef.current.marks);
        if (missing > 0) {
          const ok = await confirm({
            title: `Publish ${item.name}?`,
            body: (
              <p>
                {missing} active {missing === 1 ? 'student has' : 'students have'} no mark yet. They will see 0.
              </p>
            ),
            confirmLabel: 'Publish',
          });
          if (!ok) return;
        }
      }
      const result = await publishRun({ courseId, itemId: item.id, published: next });
      if (result.ok) setPublished((current) => ({ ...current, [item.id]: next }));
    },
    [published, confirm, activeIds, publishRun, courseId],
  );

  const renderMenu = useMemo(() => {
    if (readOnly) return null;
    return function renderItemMenu(item: GridItem) {
      const menuItems: MenuItem[] = [];
      if (canManage) {
        menuItems.push({
          label: published[item.id] ? 'Unpublish' : 'Publish',
          icon: published[item.id] ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />,
          onSelect: () => void togglePublished(item),
        });
        menuItems.push({
          label: 'Email marks',
          icon: <Mail aria-hidden="true" />,
          href: routes.portal(courseId, item.id),
        });
      }
      menuItems.push({
        label: 'Paste ID and marks',
        icon: <ClipboardPaste aria-hidden="true" />,
        onSelect: () => setPasteFor(item),
      });
      if (item.kind === 'bonus' && attendance) {
        menuItems.push({
          label: 'Fill from attendance',
          icon: <Sparkles aria-hidden="true" />,
          onSelect: () => setFillFor(item),
        });
      }
      return <Menu label={`Actions for ${item.name}`} items={menuItems} />;
    };
  }, [readOnly, canManage, published, courseId, attendance, togglePublished]);

  // ---- Derived values ----

  const gComponent = useMemo<GComponent>(() => ({ ...component, position: 0 }), [component]);
  const gItems = useMemo<GItem[]>(
    () =>
      items.map((item, index) => ({
        id: item.id,
        componentId: component.id,
        name: item.name,
        maxMarks: item.maxMarks,
        kind: item.kind,
        published: item.published,
        position: index,
      })),
    [items, component.id],
  );
  const adjustmentsOf = useMemo(() => {
    const map = new Map<string, GAdjustment[]>();
    for (const adjustment of adjustments)
      map.set(adjustment.enrollmentId, [...(map.get(adjustment.enrollmentId) ?? []), adjustment]);
    return map;
  }, [adjustments]);

  const scores = useMemo(() => {
    const out: Record<string, number> = {};
    for (const student of students) {
      out[student.enrollmentId] = computeComponentScore({
        component: gComponent,
        items: gItems,
        marks: state.marks[student.enrollmentId] ?? {},
        adjustments: adjustmentsOf.get(student.enrollmentId) ?? NO_ADJUSTMENTS,
        audience: 'staff',
      }).score;
    }
    return out;
  }, [students, gComponent, gItems, state.marks, adjustmentsOf]);

  const averages = useMemo(
    () =>
      columnAverages(
        items.map((item) => item.id),
        activeIds,
        state.marks,
      ),
    [items, activeIds, state.marks],
  );
  const scoreStat = useMemo(() => computeStat(activeIds.map((id) => scores[id] ?? 0)), [activeIds, scores]);
  const invalid = errorCount(state.errors);

  const regularCount = items.filter((item) => item.kind === 'regular').length;
  const description = `Weight ${fmt(component.weight)}. ${ruleSummary(component, regularCount)}`;

  const idStudents = useMemo(
    () =>
      students.map((student) => ({
        enrollmentId: student.enrollmentId,
        studentCode: student.studentCode,
        name: student.name,
        withdrawn: student.withdrawn,
      })),
    [students],
  );

  const exportHref = routes.apiGradesExport(courseId, { kind: 'marks', format: 'csv', component: component.id });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={component.name}
        description={description}
        actions={
          <>
            {editable ? (
              <SaveStatus status={queue.status} pendingCount={queue.pendingCount} onRetry={() => void queue.retry()} />
            ) : null}
            <a href={exportHref} download className={buttonClasses('secondary', 'sm')}>
              <Download aria-hidden="true" />
              Download CSV
            </a>
            {canManage && !readOnly && items.length > 0 ? (
              <Link href={routes.portalComponentEmail(courseId, component.id)} className={buttonClasses('secondary', 'sm')}>
                <Mail aria-hidden="true" />
                Email marks
              </Link>
            ) : null}
          </>
        }
      />
      {components.length > 1 ? (
        <Tabs
          aria-label="Components"
          items={components.map((entry) => ({ value: entry.id, label: entry.name }))}
          value={component.id}
          onChange={(id) => router.push(routes.marks(courseId, id))}
        />
      ) : null}
      {saveError && queue.status === 'error' ? (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          Marks were not saved: {saveError} Your edits are kept in this browser. Use Retry.
        </p>
      ) : null}

      {items.length === 0 ? (
        <EmptyState
          icon={<FileSpreadsheet />}
          title="This component has no items"
          description={
            canManage
              ? 'Add items on the Assessments page, then enter marks here.'
              : 'Ask the course owner to add items.'
          }
          action={
            canManage && !readOnly ? (
              <Link href={routes.assessments(courseId)} className={buttonClasses('primary', 'md')}>
                Go to Assessments
              </Link>
            ) : undefined
          }
        />
      ) : students.length === 0 ? (
        <EmptyState
          icon={<FileSpreadsheet />}
          title="No students yet"
          description="Add students to the course, then enter marks here."
          action={
            <Link href={routes.students(courseId)} className={buttonClasses('primary', 'md')}>
              Go to Students
            </Link>
          }
        />
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-fg-muted">
            <SearchInput
              ref={searchRef}
              value={query}
              onChange={setQuery}
              placeholder="Search name or ID"
              aria-label="Search students by name or ID"
              className="w-full sm:w-72"
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== 'ArrowDown') return;
                event.preventDefault();
                if (shownActive.length > 0) focusCell({ row: 0, col: Math.min(lastCol.current, items.length - 1) });
              }}
            />
            <p className="hidden min-w-0 flex-1 lg:block">
              {editable
                ? 'Type an ID and press Enter to jump to that student, then Enter again for the next one. Arrow keys move between cells, Esc undoes a cell, and you can paste a block from a sheet.'
                : 'This course is archived, so marks cannot be changed.'}
            </p>
            {invalid > 0 ? (
              <p role="status" className="font-medium text-danger">
                {invalid} {invalid === 1 ? 'cell needs' : 'cells need'} fixing and {invalid === 1 ? 'is' : 'are'} not
                saved.
              </p>
            ) : null}
          </div>
          <div className="max-h-[calc(100dvh-8rem)] min-h-72 overflow-auto rounded-xl border border-line bg-surface shadow-sm">
            <table className="w-full border-separate border-spacing-0 text-left text-sm">
              <GridHead items={items} published={published} weight={component.weight} renderMenu={renderMenu} />
              <tbody>
                {shownStudents.map((student, index) => (
                  <GridRow
                    key={student.enrollmentId}
                    student={student}
                    rowIndex={student.withdrawn ? -1 : index}
                    position={positionOf.get(student.enrollmentId) ?? index + 1}
                    items={items}
                    marks={state.marks[student.enrollmentId]}
                    drafts={state.drafts[student.enrollmentId]}
                    errors={state.errors[student.enrollmentId]}
                    score={scores[student.enrollmentId] ?? 0}
                    scoreDecimals={component.decimals ?? 2}
                    editable={editable}
                    handlers={handlers}
                  />
                ))}
                {shownStudents.length === 0 ? (
                  <tr>
                    <td colSpan={items.length + 4} className="px-4 py-10 text-center text-sm text-fg-muted">
                      No students match.
                    </td>
                  </tr>
                ) : null}
              </tbody>
              <GridFoot
                items={items}
                averages={averages}
                scoreStat={scoreStat}
                activeCount={activeStudents.length}
              />
            </table>
          </div>
        </div>
      )}

      {pasteFor ? (
        <PasteIdsDialog
          itemName={pasteFor.name}
          maxMarks={pasteFor.maxMarks}
          students={idStudents}
          onApply={applyIdMatches}
          onClose={() => setPasteFor(null)}
        />
      ) : null}
      {fillFor && attendance ? (
        <FillBonusDialog
          courseId={courseId}
          itemId={fillFor.id}
          itemName={fillFor.name}
          maxMarks={fillFor.maxMarks}
          attendance={attendance}
          activeEnrollmentIds={activeIds}
          existingMarks={activeIds.filter((id) => state.marks[id]?.[fillFor.id] !== undefined).length}
          onFilled={applyFilled}
          onClose={() => setFillFor(null)}
        />
      ) : null}
    </div>
  );
}
