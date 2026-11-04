// Client-safe helpers for keyboard entry, searching and cycling statuses. No I/O.
import { nextStatusKey, type AttendanceConfig } from '@/lib/attendance';

type CodeStatus = { key: string; code: string };
type StatusList<S extends CodeStatus> = { statuses: ReadonlyArray<S> };

export type TypedCode<S extends CodeStatus> = { status: S | null; buffer: string };

/**
 * One key press while typing codes. Codes can be up to three characters, so a prefix of a longer
 * code waits in `buffer` for the next key. A key that fits nothing starts over from itself.
 */
export function typeCode<S extends CodeStatus>(config: StatusList<S>, buffer: string, char: string): TypedCode<S> {
  const attempt = (text: string): TypedCode<S> | null => {
    const lower = text.toLowerCase();
    const exact = config.statuses.find((s) => s.code.toLowerCase() === lower);
    if (exact) return { status: exact, buffer: '' };
    if (config.statuses.some((s) => s.code.toLowerCase().startsWith(lower))) return { status: null, buffer: lower };
    return null;
  };
  return attempt(buffer + char) ?? attempt(char) ?? { status: null, buffer: '' };
}

/** Click order: unmarked, then each status in order (nextStatusKey), then back to unmarked. */
export function cycleStatus(config: Pick<AttendanceConfig, 'statuses' | 'presentKey'>, key: string | null): string | null {
  const last = config.statuses.at(-1);
  if (key === null) return config.statuses[0]?.key ?? config.presentKey;
  if (last && key === last.key) return null;
  return nextStatusKey(config, key);
}

export type SearchableStudent = { name: string; code: string };

/** Digits match anywhere in the ID. Words must all appear in the name. Blank shows everyone. */
export function matchesStudent(student: SearchableStudent, query: string): boolean {
  const text = query.trim().toLowerCase();
  if (text === '') return true;
  if (/^\d+$/.test(text)) return student.code.includes(text);
  const name = student.name.toLowerCase();
  return text.split(/\s+/).every((word) => name.includes(word) || student.code.toLowerCase().includes(word));
}

/** Splits an ID so the last three digits can be emphasized: 21301102 gives 21301 and 102. */
export function splitStudentCode(code: string): { head: string; tail: string } {
  if (code.length <= 3) return { head: '', tail: code };
  return { head: code.slice(0, -3), tail: code.slice(-3) };
}
