const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const DAY_MS = 86_400_000;

/** Parses 'YYYY-MM-DD' as a UTC calendar date. Null when malformed or not a real date. */
export function parseISODate(iso: string): Date | null {
  const match = ISO_DATE.exec(iso);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  const same = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return same ? date : null;
}

export function isISODate(value: string): boolean {
  return parseISODate(value) !== null;
}

function requireDate(iso: string): Date {
  const date = parseISODate(iso);
  if (date === null) throw new RangeError(`Invalid ISO date: ${iso}`);
  return date;
}

function toISO(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function zonedParts(ms: number, timeZone: string, options: Intl.DateTimeFormatOptions) {
  const make = (zone: string) => new Intl.DateTimeFormat('en-US', { ...options, timeZone: zone }).formatToParts(new Date(ms));
  try {
    return make(timeZone);
  } catch {
    return make('UTC');
  }
}

function partValue(parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes): string {
  return parts.find((p) => p.type === type)?.value ?? '';
}

/** Today's calendar date in the given IANA time zone. `now` is for tests. */
export function todayISO(timeZone: string, now: number = Date.now()): string {
  const parts = zonedParts(now, timeZone, { year: 'numeric', month: '2-digit', day: '2-digit' });
  return `${partValue(parts, 'year')}-${partValue(parts, 'month')}-${partValue(parts, 'day')}`;
}

/** '2026-10-04' gives '04 Oct'. Malformed input is returned unchanged. */
export function formatDateShort(iso: string): string {
  const date = parseISODate(iso);
  if (date === null) return iso;
  return `${String(date.getUTCDate()).padStart(2, '0')} ${MONTHS[date.getUTCMonth()] ?? ''}`;
}

/** '2026-10-04' gives 'Sun, 04 Oct 2026'. Malformed input is returned unchanged. */
export function formatDateLong(iso: string): string {
  const date = parseISODate(iso);
  if (date === null) return iso;
  const weekday = WEEKDAYS[date.getUTCDay()] ?? '';
  return `${weekday}, ${formatDateShort(iso)} ${date.getUTCFullYear()}`;
}

/** '04 Oct 2026, 3:15 PM' in the given time zone. */
export function formatDateTime(ms: number, timeZone: string): string {
  const parts = zonedParts(ms, timeZone, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  const date = `${partValue(parts, 'day')} ${partValue(parts, 'month')} ${partValue(parts, 'year')}`;
  const time = `${partValue(parts, 'hour')}:${partValue(parts, 'minute')} ${partValue(parts, 'dayPeriod')}`;
  return `${date}, ${time}`;
}

/** Throws RangeError for a malformed date, so validate user input with isISODate first. */
export function addDays(iso: string, days: number): string {
  const date = requireDate(iso);
  return toISO(new Date(date.getTime() + days * DAY_MS));
}

/** 0 = Sunday. Throws RangeError for a malformed date. */
export function weekdayOf(iso: string): number {
  return requireDate(iso).getUTCDay();
}
