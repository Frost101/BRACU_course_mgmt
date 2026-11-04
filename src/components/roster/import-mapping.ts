// Pure helpers for the import page: find the header row, map columns, and build roster rows.
// Client-safe. No imports from the server.

export type ColumnField = 'id' | 'name' | 'email' | 'serial';
export type ColumnMapping = Record<ColumnField, number | null>;
export type ImportRow = { studentCode: string; name: string; email: string | null; serial: number | null };

export const COLUMN_FIELDS: readonly ColumnField[] = ['id', 'name', 'email', 'serial'];

export const FIELD_LABELS: Record<ColumnField, string> = {
  id: 'Student ID',
  name: 'Name',
  email: 'Email',
  serial: 'Sl',
};

/** Header texts after normalizeHeader. 'ID #' becomes 'id' and 'E-mail' becomes 'e mail'. */
const ALIASES: Record<ColumnField, readonly string[]> = {
  id: ['id', 'student id', 'studentid', 'student code', 'id no', 'student no'],
  name: ['name', 'student name', 'full name'],
  email: ['email', 'e mail', 'mail', 'email address', 'email id'],
  serial: ['sl', 'sl no', 'serial', 'serial no', 's l'],
};

export function normalizeHeader(text: string): string {
  return text
    .replace(/^﻿/, '')
    .toLowerCase()
    .replace(/[_\-.#:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function emptyMapping(): ColumnMapping {
  return { id: null, name: null, email: null, serial: null };
}

/** Matches header cells to fields by alias. Each column and each field is used once. */
export function mappingFromHeader(header: readonly string[]): ColumnMapping {
  const mapping = emptyMapping();
  const used = new Set<number>();
  const normalized = header.map(normalizeHeader);
  for (const field of COLUMN_FIELDS) {
    const index = normalized.findIndex((cell, position) => !used.has(position) && ALIASES[field].includes(cell));
    if (index >= 0) {
      mapping[field] = index;
      used.add(index);
    }
  }
  return mapping;
}

/** A first row counts as a header when at least one cell is a known ID or name heading. */
export function looksLikeHeader(row: readonly string[]): boolean {
  const mapping = mappingFromHeader(row);
  return mapping.id !== null || mapping.name !== null;
}

const SAMPLE_SIZE = 25;
const ID_LIKE = /^(\d{5,}(\.0+)?|\d+(\.\d+)?[eE][+-]?\d+)$/;
const SERIAL_LIKE = /^\d{1,4}$/;

function share(values: readonly string[], test: (value: string) => boolean): number {
  const filled = values.map((value) => value.trim()).filter((value) => value !== '');
  if (filled.length === 0) return 0;
  return filled.filter(test).length / filled.length;
}

/** Guesses the columns of data with no header from what the cells look like. */
export function guessMapping(rows: readonly (readonly string[])[]): ColumnMapping {
  const sample = rows.slice(0, SAMPLE_SIZE);
  const width = sample.reduce((max, row) => Math.max(max, row.length), 0);
  const columns = Array.from({ length: width }, (_, index) => sample.map((row) => row[index] ?? ''));
  const mapping = emptyMapping();
  const used = new Set<number>();
  const pick = (field: ColumnField, test: (value: string) => boolean, minShare: number) => {
    const index = columns.findIndex((values, position) => !used.has(position) && share(values, test) >= minShare);
    if (index >= 0) {
      mapping[field] = index;
      used.add(index);
    }
  };
  pick('email', (value) => value.includes('@'), 0.5);
  pick('id', (value) => ID_LIKE.test(value), 0.5);
  pick('serial', (value) => SERIAL_LIKE.test(value), 0.5);
  pick('name', (value) => /[A-Za-z]/.test(value) && !value.includes('@'), 0.5);
  return mapping;
}

export type Detection = { hasHeader: boolean; mapping: ColumnMapping };

export function detectMapping(rows: readonly (readonly string[])[]): Detection {
  const first = rows[0];
  if (first !== undefined && looksLikeHeader(first)) {
    return { hasHeader: true, mapping: mappingFromHeader(first) };
  }
  return { hasHeader: false, mapping: guessMapping(rows) };
}

/** Rows with every cell blank are dropped (pasted sheets often end with empty lines). */
export function dropBlankRows(rows: readonly (readonly string[])[]): string[][] {
  return rows.filter((row) => row.some((cell) => cell.trim() !== '')).map((row) => [...row]);
}

function cellAt(row: readonly string[], index: number | null): string {
  return index === null ? '' : (row[index] ?? '').trim();
}

function parseSerial(text: string): number | null {
  if (text === '') return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** Builds roster rows from raw rows. Skips the header row when `hasHeader` is true. */
export function buildImportRows(rows: readonly (readonly string[])[], mapping: ColumnMapping, hasHeader: boolean): ImportRow[] {
  const data = hasHeader ? rows.slice(1) : rows;
  return data.map((row) => {
    const email = cellAt(row, mapping.email);
    return {
      studentCode: cellAt(row, mapping.id),
      name: cellAt(row, mapping.name),
      email: email === '' ? null : email,
      serial: parseSerial(cellAt(row, mapping.serial)),
    };
  });
}
