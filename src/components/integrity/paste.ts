import { clean, roundHalfUp } from '@/lib/grading';
import { normalizeStudentCode } from '@/lib/students';
import { AI_HIDDEN_NOTE, isHttpUrl, statusForPaste, type CaseStatus } from '@/lib/validation/integrity';
import { indexStudents, type StudentRef } from '@/components/adjustments/paste';

export { readPastedRows } from '@/components/adjustments/paste';

export type PercentCell =
  | { kind: 'blank' }
  | { kind: 'hidden' }
  | { kind: 'number'; value: number; hadPercentSign: boolean }
  | { kind: 'invalid' };

const PLAIN_NUMBER = /^(\d+(?:\.\d+)?|\.\d+)$/;

/** '12%' and '12' both give 12. '*%' (and '*') mean the score is hidden. Blank and '-' mean nothing. */
export function parsePercentCell(text: string): PercentCell {
  const trimmed = text.trim();
  if (trimmed === '' || trimmed === '-') return { kind: 'blank' };
  if (/^\*\s*%?$/.test(trimmed)) return { kind: 'hidden' };
  const hadPercentSign = trimmed.endsWith('%');
  const body = (hadPercentSign ? trimmed.slice(0, -1) : trimmed).trim();
  if (!PLAIN_NUMBER.test(body)) return { kind: 'invalid' };
  const value = Number(body);
  return Number.isFinite(value) ? { kind: 'number', value, hadPercentSign } : { kind: 'invalid' };
}

/**
 * A column is read as fractions when it has numbers, none carries a percent sign and every one is 1 or less.
 * A column of '12%' values is never fractions.
 */
export function isFractionColumn(cells: ReadonlyArray<PercentCell>): boolean {
  let numbers = 0;
  for (const cell of cells) {
    if (cell.kind !== 'number') continue;
    if (cell.hadPercentSign || cell.value > 1) return false;
    numbers += 1;
  }
  return numbers > 0;
}

export type PenaltyParse = { ok: true; value: number | null } | { ok: false; error: string };

/** Blank or zero gives null. Any other number gives its absolute value (the sheet used -1 to -5). */
export function parsePenaltyCell(text: string): PenaltyParse {
  const trimmed = text.trim();
  if (trimmed === '' || trimmed === '-') return { ok: true, value: null };
  const match = /^[+\-−]?\s*(\d+(?:\.\d+)?|\.\d+)$/.exec(trimmed);
  const digits = match?.[1];
  if (digits === undefined) return { ok: false, error: 'Penalty is not a number.' };
  const value = Number(digits);
  if (!Number.isFinite(value)) return { ok: false, error: 'Penalty is not a number.' };
  if (Math.abs(value * 100 - Math.round(value * 100)) >= 1e-6) return { ok: false, error: 'Penalty: use at most 2 decimals.' };
  if (value > 1000) return { ok: false, error: 'Penalty is too large.' };
  return { ok: true, value: value === 0 ? null : value };
}

export type PastedCase = {
  line: number;
  code: string;
  enrollmentId: string | null;
  name: string | null;
  similarity: number | null;
  aiPercent: number | null;
  /** The AI cell was '*%'. */
  aiHidden: boolean;
  link: string | null;
  /** A link was given but it is not http or https, so it is dropped. */
  linkDropped: boolean;
  penalty: number | null;
  status: CaseStatus;
  note: string | null;
  problems: string[];
};

export type FractionMode = 'auto' | 'asGiven';

export type CasePasteSummary = {
  rows: PastedCase[];
  ready: PastedCase[];
  /** Columns that look like fractions. */
  fractionColumns: { similarity: boolean; ai: boolean };
  /** Columns actually multiplied by 100 under the chosen mode. */
  appliedFractions: { similarity: boolean; ai: boolean };
  unknownIds: number;
  invalidValues: number;
  droppedLinks: number;
  hiddenAi: number;
};

function toPercent(cell: PercentCell, fractions: boolean): number | null {
  if (cell.kind !== 'number') return null;
  return fractions ? roundHalfUp(clean(cell.value * 100), 2) : roundHalfUp(cell.value, 2);
}

/** Rows are [ID, similarity, AI %, link, penalty]. */
export function parseCasePaste(
  rows: ReadonlyArray<ReadonlyArray<string>>,
  students: ReadonlyArray<StudentRef>,
  mode: FractionMode = 'auto',
): CasePasteSummary {
  const index = indexStudents(students);
  const similarityCells = rows.map((row) => parsePercentCell(row[1] ?? ''));
  const aiCells = rows.map((row) => parsePercentCell(row[2] ?? ''));
  const fractionColumns = { similarity: isFractionColumn(similarityCells), ai: isFractionColumn(aiCells) };
  const appliedFractions = {
    similarity: mode === 'auto' && fractionColumns.similarity,
    ai: mode === 'auto' && fractionColumns.ai,
  };

  let unknownIds = 0;
  let invalidValues = 0;
  let droppedLinks = 0;
  let hiddenAi = 0;

  const parsed = rows.map<PastedCase>((row, position) => {
    const code = (row[0] ?? '').trim();
    const normalized = normalizeStudentCode(code);
    const student = normalized === null ? undefined : index.get(normalized);
    const similarityCell = similarityCells[position] ?? { kind: 'blank' as const };
    const aiCell = aiCells[position] ?? { kind: 'blank' as const };
    const penalty = parsePenaltyCell(row[4] ?? '');
    const linkText = (row[3] ?? '').trim();
    const linkDropped = linkText !== '' && !isHttpUrl(linkText);
    const similarity = toPercent(similarityCell, appliedFractions.similarity);
    const aiPercent = toPercent(aiCell, appliedFractions.ai);
    const aiHidden = aiCell.kind === 'hidden';

    const problems: string[] = [];
    if (!student) {
      problems.push('Not an active student in this course.');
      unknownIds += 1;
    }
    let invalid = false;
    if (similarityCell.kind === 'invalid') {
      problems.push('Similarity is not a number.');
      invalid = true;
    } else if (similarity !== null && similarity > 100) {
      problems.push('Similarity is over 100.');
      invalid = true;
    }
    if (aiCell.kind === 'invalid') {
      problems.push('AI % is not a number.');
      invalid = true;
    } else if (aiPercent !== null && aiPercent > 100) {
      problems.push('AI % is over 100.');
      invalid = true;
    }
    if (!penalty.ok) {
      problems.push(penalty.error);
      invalid = true;
    }
    if (invalid) invalidValues += 1;
    if (linkDropped) droppedLinks += 1;
    if (aiHidden) hiddenAi += 1;

    const penaltyValue = penalty.ok ? penalty.value : null;
    return {
      line: position + 1,
      code,
      enrollmentId: student?.id ?? null,
      name: student?.name ?? null,
      similarity,
      aiPercent,
      aiHidden,
      link: linkText === '' || linkDropped ? null : linkText,
      linkDropped,
      penalty: penaltyValue,
      status: statusForPaste({ similarity, aiPercent, penalty: penaltyValue }),
      note: aiHidden ? AI_HIDDEN_NOTE : null,
      problems,
    };
  });

  return {
    rows: parsed,
    ready: parsed.filter((row) => row.problems.length === 0),
    fractionColumns,
    appliedFractions,
    unknownIds,
    invalidValues,
    droppedLinks,
    hiddenAi,
  };
}
