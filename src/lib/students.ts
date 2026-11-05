const PLAIN_DIGITS = /^\d+$/;
const DIGITS_WITH_ZERO_FRACTION = /^(\d+)\.0*$/;
const SCIENTIFIC = /^\d+(\.\d+)?[eE][+-]?\d+$/;

/**
 * Spreadsheets turn long IDs into numbers: '2.1201253E7', 21301293.0 and '21301293'
 * all mean a plain digit string. Other codes are trimmed and uppercased.
 */
export function normalizeStudentCode(raw: string | number): string | null {
  const text = (typeof raw === 'number' ? (Number.isFinite(raw) ? String(raw) : '') : raw).trim();
  if (text === '') return null;
  if (PLAIN_DIGITS.test(text)) return text;
  const fraction = DIGITS_WITH_ZERO_FRACTION.exec(text);
  if (fraction?.[1] !== undefined) return fraction[1];
  if (SCIENTIFIC.test(text)) {
    const value = Number(text);
    if (Number.isSafeInteger(value)) return String(value);
  }
  return text.toUpperCase();
}

export function normalizeEmail(raw: string | null | undefined): string | null {
  const email = (raw ?? '').trim().toLowerCase();
  return email === '' ? null : email;
}

export function isValidEmail(value: string): boolean {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

/** 'cse 220' gives 'CSE220'. */
export function normalizeCourseCode(raw: string): string {
  return raw.replace(/\s+/g, '').toUpperCase();
}

const SEASON_YEAR = /^(spring|summer|fall)[\s-]*'?(\d{4}|\d{2})$/i;
const YEAR_SEASON = /^(\d{4}|\d{2})[\s-]+(spring|summer|fall)$/i;

function titleCase(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

function fullYear(digits: string): string {
  return digits.length === 2 ? `20${digits}` : digits;
}

/** 'Fall 26' gives 'Fall 2026'. Input that does not look like a semester is returned trimmed. */
export function normalizeSemester(raw: string): string {
  const text = raw.trim();
  const seasonFirst = SEASON_YEAR.exec(text);
  if (seasonFirst?.[1] !== undefined && seasonFirst[2] !== undefined) {
    return `${titleCase(seasonFirst[1])} ${fullYear(seasonFirst[2])}`;
  }
  const yearFirst = YEAR_SEASON.exec(text);
  if (yearFirst?.[1] !== undefined && yearFirst[2] !== undefined) {
    return `${titleCase(yearFirst[2])} ${fullYear(yearFirst[1])}`;
  }
  return text;
}

/** Orders students by ID as numbers when both are digits (so 8 and 10 digit IDs sort sensibly), else as text. */
export function compareStudentCodes(a: string, b: string): number {
  return a.localeCompare(b, 'en', { numeric: true });
}
