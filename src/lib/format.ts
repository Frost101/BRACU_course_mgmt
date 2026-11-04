import { roundHalfUp } from './grading/round';

/** Rounds half up to `decimals` and drops trailing zeros. Null, undefined and NaN give ''. */
export function fmt(n: number | null | undefined, decimals = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '';
  const text = roundHalfUp(n, decimals).toFixed(decimals);
  return text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text;
}

/** n is already a percentage (0 to 100): 55 gives '55%', 26.5 gives '26.5%'. */
export function fmtPercent(n: number | null | undefined): string {
  const text = fmt(n, 1);
  return text === '' ? '' : `${text}%`;
}

/** Adds a plus sign to positive numbers: 2 gives '+2', -1.5 gives '-1.5'. */
export function fmtSigned(n: number | null | undefined): string {
  const text = fmt(n);
  if (text === '' || text === '0' || text.startsWith('-')) return text;
  return `+${text}`;
}
