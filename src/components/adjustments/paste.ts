import { parseDelimited } from '@/lib/csv';
import { normalizeStudentCode } from '@/lib/students';
import { POINTS_LIMIT, REASON_LIMIT } from '@/lib/validation/adjustments';

export type StudentRef = { id: string; code: string; name: string };

export type PointsParse = { ok: true; value: number } | { ok: false; error: string };

const POINTS_PATTERN = /^([+\-−])?\s*(\d+(?:\.\d+)?|\.\d+)$/;

/** '2', '+2', '-1.5' and '.5' parse. Zero, more than 2 decimals and huge values do not. */
export function parsePoints(text: string): PointsParse {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: false, error: 'Enter the points.' };
  const match = POINTS_PATTERN.exec(trimmed);
  const digits = match?.[2];
  if (!match || digits === undefined) return { ok: false, error: 'Not a number.' };
  const magnitude = Number(digits);
  if (!Number.isFinite(magnitude)) return { ok: false, error: 'Not a number.' };
  if (Math.abs(magnitude * 100 - Math.round(magnitude * 100)) >= 1e-6) return { ok: false, error: 'Use at most 2 decimals.' };
  if (magnitude === 0) return { ok: false, error: 'Points cannot be 0.' };
  if (magnitude > POINTS_LIMIT) return { ok: false, error: `Use ${POINTS_LIMIT} points or fewer.` };
  const negative = match[1] === '-' || match[1] === '−';
  return { ok: true, value: negative ? -magnitude : magnitude };
}

const HEADER_PATTERN = /^(student[\s_]*)?(id|code)$/i;

/** Text from a spreadsheet to rows. Blank lines go; a first row that looks like a header goes too. */
export function readPastedRows(text: string): string[][] {
  const rows = parseDelimited(text, 'auto')
    .map((row) => row.map((cell) => cell.trim()))
    .filter((row) => row.some((cell) => cell !== ''));
  const first = rows[0]?.[0];
  if (first !== undefined && HEADER_PATTERN.test(first)) return rows.slice(1);
  return rows;
}

export type PastedAdjustment = {
  line: number;
  code: string;
  enrollmentId: string | null;
  name: string | null;
  points: number | null;
  reason: string;
  /** Blocking problems. A row with any problem is skipped. */
  problems: string[];
};

export type AdjustmentPasteSummary = {
  rows: PastedAdjustment[];
  ready: PastedAdjustment[];
  unknownIds: number;
  invalidPoints: number;
};

export function indexStudents(students: ReadonlyArray<StudentRef>): Map<string, StudentRef> {
  const index = new Map<string, StudentRef>();
  for (const student of students) index.set(normalizeStudentCode(student.code) ?? student.code, student);
  return index;
}

/** Rows are [ID, points, optional reason]. */
export function parseAdjustmentPaste(rows: ReadonlyArray<ReadonlyArray<string>>, students: ReadonlyArray<StudentRef>): AdjustmentPasteSummary {
  const index = indexStudents(students);
  let unknownIds = 0;
  let invalidPoints = 0;
  const parsed = rows.map<PastedAdjustment>((row, position) => {
    const code = (row[0] ?? '').trim();
    const normalized = normalizeStudentCode(code);
    const student = normalized === null ? undefined : index.get(normalized);
    const points = parsePoints(row[1] ?? '');
    const reason = (row[2] ?? '').trim();
    const problems: string[] = [];
    if (!student) {
      problems.push('Not an active student in this course.');
      unknownIds += 1;
    }
    if (!points.ok) {
      problems.push(points.error);
      invalidPoints += 1;
    }
    if (reason.length > REASON_LIMIT) problems.push(`Reason is over ${REASON_LIMIT} characters.`);
    return {
      line: position + 1,
      code,
      enrollmentId: student?.id ?? null,
      name: student?.name ?? null,
      points: points.ok ? points.value : null,
      reason,
      problems,
    };
  });
  return {
    rows: parsed,
    ready: parsed.filter((row) => row.problems.length === 0),
    unknownIds,
    invalidPoints,
  };
}
