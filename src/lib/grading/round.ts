import type { GradingConfig, ScaleRow, Suffix } from './types';

/** Rounds half away from zero. The toFixed step removes binary noise such as 2.675 * 100. */
export function roundHalfUp(x: number, decimals: number): number {
  if (!Number.isFinite(x)) return x;
  const factor = 10 ** decimals;
  const scaled = Number((x * factor).toFixed(6));
  const rounded = scaled < 0 ? -Math.round(-scaled) : Math.round(scaled);
  return rounded === 0 ? 0 : rounded / factor;
}

export function clean(x: number): number {
  return roundHalfUp(x, 6);
}

export function floor2(x: number): number {
  return Math.floor(Number((x * 100).toFixed(6))) / 100;
}

/**
 * Turns the unrounded total t into the rounded total. A no-bump threshold th with
 * t < th <= rounded would be reached only by rounding up, so such a total is kept
 * unrounded (floor2) and stays below th.
 */
export function applyTotalRounding(t: number, grading: GradingConfig): number {
  if (!grading.roundTotal) return floor2(t);
  const rounded = roundHalfUp(t, 0);
  const wouldBump = grading.noBumpThresholds.some((th) => t < th && th <= rounded);
  return wouldBump ? floor2(t) : rounded;
}

/** The scale row with the highest min that the rounded total reaches, else the lowest row. */
export function scaleRowFor(rounded: number, scale: ScaleRow[]): ScaleRow | null {
  let best: ScaleRow | null = null;
  let lowest: ScaleRow | null = null;
  for (const row of scale) {
    if (lowest === null || row.min < lowest.min) lowest = row;
    if (rounded >= row.min && (best === null || row.min > best.min)) best = row;
  }
  return best ?? lowest;
}

export function letterFor(rounded: number, scale: ScaleRow[]): string {
  return scaleRowFor(rounded, scale)?.letter ?? 'F';
}

export function suffixFor(letter: string): Suffix {
  if (letter.endsWith('+')) return 'PLUS';
  if (letter.endsWith('-')) return 'MINUS';
  return 'PLAIN';
}
