// Pure helpers for the marks grid: no React, no I/O. Unit tested in grid-logic.test.ts.
import { parseDelimited } from '@/lib/csv';
import { computeStat } from '@/lib/grading';
import { parseMark } from '@/lib/marks';
import { normalizeStudentCode } from '@/lib/students';

// ---- Cell keys (autosave queue keys) ----

const KEY_SEPARATOR = '|';

export function cellKey(itemId: string, enrollmentId: string): string {
  return `${itemId}${KEY_SEPARATOR}${enrollmentId}`;
}

export function splitCellKey(key: string): { itemId: string; enrollmentId: string } | null {
  const parts = key.split(KEY_SEPARATOR);
  const itemId = parts[0];
  const enrollmentId = parts[1];
  if (parts.length !== 2 || !itemId || !enrollmentId) return null;
  return { itemId, enrollmentId };
}

// ---- One cell ----

export type CellParse = { ok: true; value: number | null } | { ok: false; error: string };

/** Like parseMark, but "12." (a decimal point just typed) counts as 12 instead of an error. */
export function interpretCell(text: string, max: number): CellParse {
  const trimmed = text.trim();
  return parseMark(/^\d+\.$/.test(trimmed) ? trimmed.slice(0, -1) : trimmed, max);
}

// ---- Keyboard navigation ----

export type GridPos = { row: number; col: number };
export type GridDims = { rows: number; cols: number };
export type NavKey = 'Enter' | 'ArrowDown' | 'ArrowUp' | 'ArrowLeft' | 'ArrowRight';

/** Where focus goes next, or null when the key would leave the grid. Enter with shift goes up. */
export function moveCell(from: GridPos, key: NavKey, dims: GridDims, shift = false): GridPos | null {
  let next: GridPos;
  switch (key) {
    case 'Enter':
      next = { row: from.row + (shift ? -1 : 1), col: from.col };
      break;
    case 'ArrowDown':
      next = { row: from.row + 1, col: from.col };
      break;
    case 'ArrowUp':
      next = { row: from.row - 1, col: from.col };
      break;
    case 'ArrowLeft':
      next = { row: from.row, col: from.col - 1 };
      break;
    case 'ArrowRight':
      next = { row: from.row, col: from.col + 1 };
      break;
  }
  if (next.row < 0 || next.row >= dims.rows || next.col < 0 || next.col >= dims.cols) return null;
  return next;
}

export function isNavKey(key: string): key is NavKey {
  return key === 'Enter' || key === 'ArrowDown' || key === 'ArrowUp' || key === 'ArrowLeft' || key === 'ArrowRight';
}

// ---- Pasting a block into the grid ----

/**
 * Splits clipboard text from a spreadsheet into rows and cells. Returns null when it is a single
 * value, so the browser's normal paste can handle it.
 */
export function parsePastedBlock(text: string): string[][] | null {
  const normalized = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  if (!normalized.includes('\t') && !normalized.includes('\n')) return null;
  return normalized.split('\n').map((line) => line.split('\t'));
}

export type PastedCell = { row: number; col: number; value: number | null };
export type PastePlan =
  { ok: true; cells: PastedCell[]; skippedRows: number; skippedCols: number } | { ok: false; error: string };

/**
 * Checks every value of a pasted block against its column's maximum before anything is applied.
 * Rows and columns that fall outside the grid are left out and counted.
 */
export function planPaste(args: {
  block: string[][];
  start: GridPos;
  rowCount: number;
  columns: ReadonlyArray<{ name: string; max: number }>;
  rowLabels?: ReadonlyArray<string>;
}): PastePlan {
  const { block, start, rowCount, columns, rowLabels } = args;
  const cells: PastedCell[] = [];
  let skippedRows = 0;
  let skippedCols = 0;
  for (let r = 0; r < block.length; r += 1) {
    const row = start.row + r;
    const line = block[r] ?? [];
    if (row >= rowCount) {
      skippedRows += 1;
      continue;
    }
    for (let c = 0; c < line.length; c += 1) {
      const col = start.col + c;
      const column = columns[col];
      if (!column) {
        if (r === 0) skippedCols += 1;
        continue;
      }
      const parsed = interpretCell(line[c] ?? '', column.max);
      if (!parsed.ok) {
        const who = rowLabels?.[row] ?? `Row ${row + 1}`;
        return { ok: false, error: `Nothing was pasted. ${who}, ${column.name}: ${parsed.error}` };
      }
      cells.push({ row, col, value: parsed.value });
    }
  }
  return { ok: true, cells, skippedRows, skippedCols };
}

// ---- Class averages ----

export type MarksByStudent = Readonly<Record<string, Readonly<Record<string, number>>>>;

export type ColumnStat = { avg: number | null; min: number | null; max: number | null; count: number };

/** Average, lowest and highest over the marks that were entered by the given (active) students. Blanks are left out. */
export function columnAverages(
  itemIds: readonly string[],
  enrollmentIds: readonly string[],
  marks: MarksByStudent,
): Record<string, ColumnStat> {
  const out: Record<string, ColumnStat> = {};
  for (const itemId of itemIds) {
    const values: number[] = [];
    for (const enrollmentId of enrollmentIds) {
      const score = marks[enrollmentId]?.[itemId];
      if (score !== undefined) values.push(score);
    }
    const stat = computeStat(values);
    out[itemId] = { avg: stat.avg, min: stat.min, max: stat.max, count: stat.count };
  }
  return out;
}

/** Number of the given students who have no mark on this item. */
export function missingCount(itemId: string, enrollmentIds: readonly string[], marks: MarksByStudent): number {
  let missing = 0;
  for (const enrollmentId of enrollmentIds) if (marks[enrollmentId]?.[itemId] === undefined) missing += 1;
  return missing;
}

// ---- Paste ID and marks ----

export type IdStudent = { enrollmentId: string; studentCode: string; name: string; withdrawn: boolean };
export type IdMarkMatch = { enrollmentId: string; code: string; name: string; value: number };
export type IdMarkAnalysis = {
  matched: IdMarkMatch[];
  /** IDs that are not in this course, or belong to a withdrawn student. */
  unknown: string[];
  invalid: Array<{ code: string; text: string; error: string }>;
  /** Rows without a mark: skipped, never cleared. */
  blank: number;
  /** IDs that appear twice: the last row wins. */
  duplicates: string[];
};

const HEADER_CELL = /^(id|student ?id|student)$/i;

/** Rows come from PasteDialog: column 1 is the student ID, column 2 the mark. A header row is skipped. */
export function analyzeIdMarks(rows: readonly string[][], students: readonly IdStudent[], max: number): IdMarkAnalysis {
  const byCode = new Map<string, IdStudent>();
  for (const student of students) {
    const code = normalizeStudentCode(student.studentCode);
    if (code) byCode.set(code, student);
  }
  const result: IdMarkAnalysis = { matched: [], unknown: [], invalid: [], blank: 0, duplicates: [] };
  const matchedIndex = new Map<string, number>();
  rows.forEach((row, index) => {
    const rawId = (row[0] ?? '').trim();
    if (index === 0 && HEADER_CELL.test(rawId)) return;
    if (rawId === '' && (row[1] ?? '').trim() === '') return;
    const code = normalizeStudentCode(rawId);
    const student = code ? byCode.get(code) : undefined;
    if (!code || !student || student.withdrawn) {
      result.unknown.push(rawId === '' ? '(no ID)' : rawId);
      return;
    }
    const text = (row[1] ?? '').trim();
    if (text === '') {
      result.blank += 1;
      return;
    }
    const parsed = interpretCell(text, max);
    if (!parsed.ok) {
      result.invalid.push({ code: student.studentCode, text, error: parsed.error });
      return;
    }
    if (parsed.value === null) {
      result.blank += 1;
      return;
    }
    const match: IdMarkMatch = {
      enrollmentId: student.enrollmentId,
      code: student.studentCode,
      name: student.name,
      value: parsed.value,
    };
    const existing = matchedIndex.get(student.enrollmentId);
    if (existing !== undefined) {
      result.matched[existing] = match;
      result.duplicates.push(student.studentCode);
    } else {
      matchedIndex.set(student.enrollmentId, result.matched.length);
      result.matched.push(match);
    }
  });
  return result;
}

/** Splits pasted text into rows of two cells: tab, comma or spaces between the ID and the mark. */
export function parseIdMarksText(text: string): string[][] {
  const trimmed = text.replace(/^﻿/, '').trim();
  if (trimmed === '') return [];
  const hasDelimiter = trimmed.includes('\t') || trimmed.includes(',');
  if (hasDelimiter) return parseDelimited(trimmed, 'auto').filter((row) => row.some((cell) => cell.trim() !== ''));
  return trimmed
    .split(/\r?\n/)
    .map((line) => line.trim().split(/\s+/))
    .filter((row) => row.length > 0 && row[0] !== '');
}

// ---- Fill bonus from attendance ----

/** First band gets min(max, 2), the second min(max, 1), the others 0. Bands are in descending order. */
export function defaultBonusValues(bandCount: number, max: number): number[] {
  return Array.from({ length: bandCount }, (_, index) =>
    index === 0 ? Math.min(max, 2) : index === 1 ? Math.min(max, 1) : 0,
  );
}

/** How many students fall in each band. `bandOf` maps enrollment to the index of its band, or null. */
export function countByBand(
  bandOf: Readonly<Record<string, number | null>>,
  enrollmentIds: readonly string[],
  bandCount: number,
): { perBand: number[]; none: number } {
  const perBand = Array.from({ length: bandCount }, () => 0);
  let none = 0;
  for (const enrollmentId of enrollmentIds) {
    const index = bandOf[enrollmentId];
    if (index === null || index === undefined || index < 0 || index >= bandCount) none += 1;
    else perBand[index] = (perBand[index] ?? 0) + 1;
  }
  return { perBand, none };
}
