import { fmt } from './format';

export type ParsedMark = { ok: true; value: number | null } | { ok: false; error: string };

const MARK_PATTERN = /^\d+(\.\d{1,2})?$/;

/** Parses what a teacher typed into a marks cell. Blank means "no mark". */
export function parseMark(text: string, max: number): ParsedMark {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: true, value: null };
  if (trimmed.startsWith('-')) return { ok: false, error: 'Marks cannot be negative.' };
  if (/^\d+,\d+$/.test(trimmed)) return { ok: false, error: 'Use a dot for decimals.' };
  if (/^\d+\.\d{3,}$/.test(trimmed)) return { ok: false, error: 'Use at most 2 decimals.' };
  if (!MARK_PATTERN.test(trimmed)) return { ok: false, error: 'Enter a number.' };
  const value = Number(trimmed);
  if (value > max) return { ok: false, error: `The maximum is ${fmt(max)}.` };
  return { ok: true, value };
}
