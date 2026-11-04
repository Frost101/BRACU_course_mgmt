import type { AttendanceConfig, AttendanceStatus } from './types';

type StatusLists = Pick<AttendanceConfig, 'statuses'>;

/** Codes are typed by the teacher, so match ignoring case and surrounding spaces. */
export function statusByCode(config: StatusLists, code: string): AttendanceStatus | null {
  const wanted = code.trim().toLowerCase();
  if (wanted === '') return null;
  return config.statuses.find((s) => s.code.toLowerCase() === wanted) ?? null;
}

export function statusByKey(config: StatusLists, key: string): AttendanceStatus | null {
  return config.statuses.find((s) => s.key === key) ?? null;
}

/** Click-to-cycle order: statuses in configured order, wrapping around. Null starts at the first. */
export function nextStatusKey(config: Pick<AttendanceConfig, 'statuses' | 'presentKey'>, key: string | null): string {
  const first = config.statuses[0];
  if (first === undefined) return config.presentKey;
  if (key === null) return first.key;
  const index = config.statuses.findIndex((s) => s.key === key);
  if (index < 0) return first.key;
  return (config.statuses[(index + 1) % config.statuses.length] ?? first).key;
}
