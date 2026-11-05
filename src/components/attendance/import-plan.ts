// Pure planner for "Import attendance": turns text pasted from the old sheet into class columns.
// No I/O, safe for client components and tests.
import { parseDelimited } from '@/lib/csv';
import { isISODate } from '@/lib/dates';

export type PlanStudent = { enrollmentId: string; code: string };
export type PlanStatus = { key: string; code: string };
export type PlanCell = { enrollmentId: string; statusKey: string };

export type PlanColumn = {
  /** Position of the column in the pasted header row. */
  index: number;
  /** The header as pasted, lines joined with a space. */
  header: string;
  label: string;
  /** YYYY-MM-DD, or null when the header has no usable date. */
  date: string | null;
  cells: PlanCell[];
  /** Cell values in this column that are not a configured code. */
  unknownCodes: string[];
};

export type ImportPlan = {
  columns: PlanColumn[];
  /** Student IDs in the sheet that are not in this course. */
  unmatchedIds: string[];
  duplicateIds: string[];
  /** Distinct unknown codes over all class columns. The import must be blocked while this is not empty. */
  unknownCodes: string[];
  /** Headers of class columns that have no marks at all. */
  skippedEmpty: string[];
  matchedStudents: number;
};

export type PlanResult = { ok: true; plan: ImportPlan } | { ok: false; error: string };

export const MAX_LABEL_LENGTH = 40;
const STUDENT_CODE = /^\d{6,10}$/;
const ID_HEADER = /^(?:student[\s_-]*id|id|student[\s_-]*(?:no|number)|id[\s_-]*(?:no|number))\.?$/i;
const SKIP_HEADER =
  /^(?:name|student name|sl|s\.l|serial|sr|no|email|e-mail|total|attended|percent|percentage|remarks?|marks?|%)(?![a-z0-9])/i;
const CLASS_LABEL = /^(?:lec(?:ture)?|l|class|cls|day|session)[\s._-]*\d+/i;

const MONTH_WORDS =
  'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const MONTH_INDEX: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

const ISO_RE = /(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/;
// Day first (BD convention). The lookbehind keeps the 1 of "Lec-1" from being read as a day.
const NUMERIC_RE = /(?<![\w-])(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?(?!\d)/;
const DAY_MONTH_RE = new RegExp(
  `(?<![\\w-])(\\d{1,2})(?:st|nd|rd|th)?[\\s./-]*(${MONTH_WORDS})(?![a-z])\\.?(?:[-/.](\\d{4}|\\d{2})|[\\s,]+(\\d{4}))?(?!\\d)`,
  'i',
);
const MONTH_DAY_RE = new RegExp(
  `(?<![a-z])(${MONTH_WORDS})(?![a-z])\\.?[\\s./-]*(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)(?:[\\s,./-]+(\\d{4})(?!\\d))?`,
  'i',
);

type FoundDate = { start: number; end: number; day: number; month: number; year: number | null };

function monthOf(word: string): number {
  return MONTH_INDEX[word.slice(0, 3).toLowerCase()] ?? 0;
}

function fullYear(text: string | undefined): number | null {
  if (text === undefined || text === '') return null;
  const value = Number(text);
  return text.length === 2 ? 2000 + value : value;
}

/** First date written in the text, as the day, month and (when present) year it names. */
function findDate(text: string): FoundDate | null {
  const iso = ISO_RE.exec(text);
  if (iso) {
    return { start: iso.index, end: iso.index + iso[0].length, year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) };
  }
  const numeric = NUMERIC_RE.exec(text);
  if (numeric) {
    return {
      start: numeric.index,
      end: numeric.index + numeric[0].length,
      day: Number(numeric[1]),
      month: Number(numeric[2]),
      year: fullYear(numeric[3]),
    };
  }
  const dayMonth = DAY_MONTH_RE.exec(text);
  if (dayMonth) {
    return {
      start: dayMonth.index,
      end: dayMonth.index + dayMonth[0].length,
      day: Number(dayMonth[1]),
      month: monthOf(dayMonth[2] ?? ''),
      year: fullYear(dayMonth[3] ?? dayMonth[4]),
    };
  }
  const monthDay = MONTH_DAY_RE.exec(text);
  if (monthDay) {
    return {
      start: monthDay.index,
      end: monthDay.index + monthDay[0].length,
      day: Number(monthDay[2]),
      month: monthOf(monthDay[1] ?? ''),
      year: fullYear(monthDay[3]),
    };
  }
  return null;
}

function toISO(year: number, month: number, day: number): string | null {
  const iso = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return isISODate(iso) ? iso : null;
}

export type HeaderDate = { date: string | null; month: number | null; hasYear: boolean };

/**
 * Reads the date in a column header. Without a year, the semester year is used. The caller moves
 * dates past the new year (see planImport). An impossible date such as 31/02 gives date null.
 */
export function parseHeaderDate(header: string, semesterYear: number): HeaderDate & { found: boolean } {
  const found = findDate(header.replace(/\s+/g, ' '));
  if (!found) return { found: false, date: null, month: null, hasYear: false };
  const year = found.year ?? semesterYear;
  const date = toISO(year, found.month, found.day);
  return { found: true, date, month: date === null ? null : found.month, hasYear: found.year !== null };
}

function headerLines(header: string): string[] {
  return header
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

/** The first line of the header with the date part removed, for example "Lec-1". */
export function headerLabel(header: string): string {
  const first = headerLines(header)[0] ?? '';
  const found = findDate(first);
  const rest = found ? `${first.slice(0, found.start)} ${first.slice(found.end)}` : first;
  return rest
    .replace(/\(\s*\)|\[\s*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-:,.;/|([]+|[\s\-:,.;/|)\]]+$/g, '')
    .trim();
}

/** Four-digit year in a semester name such as "Fall 2026". */
export function semesterYearOf(semester: string): number | null {
  const match = /(?<!\d)(\d{4})(?!\d)/.exec(semester);
  return match?.[1] ? Number(match[1]) : null;
}

/** "a, b, c and 2 more" */
export function summarizeList(items: readonly string[], limit = 6): string {
  if (items.length <= limit) return items.join(', ');
  return `${items.slice(0, limit).join(', ')} and ${items.length - limit} more`;
}

function statusKeyFor(statuses: readonly PlanStatus[], value: string): string | null {
  const wanted = value.trim().toLowerCase();
  if (wanted === '') return null;
  // Same rule as statusByCode in lib/attendance/statuses.ts: codes match ignoring case and spaces.
  return statuses.find((status) => status.code.trim().toLowerCase() === wanted)?.key ?? null;
}

function isBlank(row: readonly string[]): boolean {
  return row.every((cell) => cell.trim() === '');
}

function cellAt(row: readonly string[] | undefined, index: number): string {
  return (row?.[index] ?? '').trim();
}

function findIdColumn(header: readonly string[], rows: readonly string[][]): number {
  const named = header.findIndex((cell) => ID_HEADER.test(headerLines(cell)[0] ?? ''));
  if (named >= 0) return named;
  let best = -1;
  let bestCount = 0;
  for (let column = 0; column < header.length; column += 1) {
    let codes = 0;
    let filled = 0;
    for (const row of rows) {
      const value = cellAt(row, column);
      if (value === '') continue;
      filled += 1;
      if (STUDENT_CODE.test(value)) codes += 1;
    }
    if (codes > bestCount && codes * 2 >= filled) {
      best = column;
      bestCount = codes;
    }
  }
  return best;
}

type Candidate = { index: number; header: string; label: string; date: HeaderDate };

export function planImport(
  text: string,
  input: { students: readonly PlanStudent[]; statuses: readonly PlanStatus[]; semesterYear: number },
): PlanResult {
  const rows = parseDelimited(text, 'auto').filter((row) => !isBlank(row));
  const header = rows[0];
  if (!header || rows.length < 2) {
    return { ok: false, error: 'Paste the header row and at least one student row.' };
  }
  const body = rows.slice(1);

  const idColumn = findIdColumn(header, body);
  if (idColumn < 0) {
    return { ok: false, error: 'No student ID column found. Include the ID column in the block you copy.' };
  }

  const byCode = new Map(input.students.map((student) => [student.code.trim(), student.enrollmentId]));
  const unmatchedIds: string[] = [];
  const duplicateIds: string[] = [];
  const seenIds = new Set<string>();
  const rowByEnrollment = new Map<string, string[]>();
  for (const row of body) {
    const id = cellAt(row, idColumn);
    if (id === '') continue;
    const enrollmentId = byCode.get(id);
    if (seenIds.has(id)) {
      if (!duplicateIds.includes(id)) duplicateIds.push(id);
    }
    seenIds.add(id);
    if (enrollmentId === undefined) {
      // Summary rows such as "Total" are not student IDs, so they are not worth listing.
      if (STUDENT_CODE.test(id) && !unmatchedIds.includes(id)) unmatchedIds.push(id);
      continue;
    }
    rowByEnrollment.set(enrollmentId, row);
  }
  if (rowByEnrollment.size === 0) {
    const example = unmatchedIds.length > 0 ? ` For example ${summarizeList(unmatchedIds, 3)} is not in this course.` : '';
    return { ok: false, error: `No student ID in the sheet matches a student in this course.${example}` };
  }
  const matchedRows = [...rowByEnrollment.entries()];

  // Find the class columns.
  const candidates: Candidate[] = [];
  for (let index = 0; index < header.length; index += 1) {
    if (index === idColumn) continue;
    const raw = header[index] ?? '';
    const lines = headerLines(raw);
    const first = lines[0] ?? '';
    if (SKIP_HEADER.test(first)) continue;

    const date = parseHeaderDate(lines.join(' '), input.semesterYear);
    const label = headerLabel(raw);
    const values = matchedRows.map(([, row]) => cellAt(row, index)).filter((value) => value !== '');
    const looksLikeClass = date.found || CLASS_LABEL.test(label);
    const allCodes = values.length > 0 && values.every((value) => statusKeyFor(input.statuses, value) !== null);
    if (!looksLikeClass && !allCodes) continue;
    candidates.push({ index, header: lines.join(' '), label, date });
  }

  // Dates without a year: the semester year, plus one for months before the first dated column
  // (a Fall semester that runs into January).
  const firstMonth = candidates.find((c) => c.date.date !== null && !c.date.hasYear)?.date.month ?? null;
  const columns: PlanColumn[] = [];
  const skippedEmpty: string[] = [];
  const unknownCodes: string[] = [];
  candidates.forEach((candidate, position) => {
    let date = candidate.date.date;
    if (date !== null && !candidate.date.hasYear && firstMonth !== null && candidate.date.month !== null && candidate.date.month < firstMonth) {
      date = parseHeaderDate(candidate.header, input.semesterYear + 1).date;
    }

    const cells: PlanCell[] = [];
    const unknown: string[] = [];
    for (const [enrollmentId, row] of matchedRows) {
      const value = cellAt(row, candidate.index);
      if (value === '') continue;
      const statusKey = statusKeyFor(input.statuses, value);
      if (statusKey === null) {
        if (!unknown.includes(value)) unknown.push(value);
      } else cells.push({ enrollmentId, statusKey });
    }
    if (cells.length === 0 && unknown.length === 0) {
      skippedEmpty.push(candidate.label !== '' ? candidate.label : candidate.header);
      return;
    }
    for (const value of unknown) if (!unknownCodes.includes(value)) unknownCodes.push(value);
    const label = (candidate.label !== '' ? candidate.label : `Lec-${position + 1}`).slice(0, MAX_LABEL_LENGTH);
    columns.push({ index: candidate.index, header: candidate.header, label, date, cells, unknownCodes: unknown });
  });

  if (columns.length === 0) {
    return {
      ok: false,
      error:
        skippedEmpty.length > 0
          ? 'The class columns in the sheet have no marks.'
          : 'No class columns found. Copy the block starting at the header row, with one column per class.',
    };
  }

  return { ok: true, plan: { columns, unmatchedIds, duplicateIds, unknownCodes, skippedEmpty, matchedStudents: rowByEnrollment.size } };
}

export type SessionLite = { id: string; date: string; label: string };

/** The class an imported column adds to: same date, preferring the same label, else the first one that day. */
export function findTargetSession(sessions: readonly SessionLite[], date: string, label: string): SessionLite | null {
  const sameDay = sessions.filter((session) => session.date === date);
  const wanted = label.trim().toLowerCase();
  return sameDay.find((session) => session.label.trim().toLowerCase() === wanted) ?? sameDay[0] ?? null;
}

export type CellTally = { fresh: number; same: number; different: number };

/** How many cells have no mark yet, already have the same mark, or have a different mark. */
export function tallyCells(
  cells: readonly PlanCell[],
  sessionId: string | null,
  existing: ReadonlyMap<string, string>,
): CellTally {
  const tally: CellTally = { fresh: 0, same: 0, different: 0 };
  for (const cell of cells) {
    const current = sessionId === null ? undefined : existing.get(`${sessionId}:${cell.enrollmentId}`);
    if (current === undefined) tally.fresh += 1;
    else if (current === cell.statusKey) tally.same += 1;
    else tally.different += 1;
  }
  return tally;
}
