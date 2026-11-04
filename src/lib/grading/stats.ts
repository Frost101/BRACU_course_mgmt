import { clean } from './round';
import type { Stat } from './types';

export function emptyStat(): Stat {
  return { avg: null, min: null, max: null, median: null, count: 0 };
}

export function computeStat(values: number[]): Stat {
  const n = values.length;
  if (n === 0) return emptyStat();
  const sorted = [...values].sort((a, b) => a - b);
  // Indexes are always in range here; the fallback only satisfies noUncheckedIndexedAccess.
  const at = (i: number) => sorted[i] ?? 0;
  const mid = Math.floor(n / 2);
  const median = n % 2 === 1 ? at(mid) : (at(mid - 1) + at(mid)) / 2;
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return { avg: clean(sum / n), min: clean(at(0)), max: clean(at(n - 1)), median: clean(median), count: n };
}
