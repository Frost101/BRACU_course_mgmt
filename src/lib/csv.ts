export type CsvCell = string | number | boolean | null | undefined;

const BOM = '﻿';
const FORMULA_START = /^[=+\-@\t\r]/;
const NEEDS_QUOTES = /[",\r\n]/;

function cellText(cell: CsvCell): string {
  if (cell === null || cell === undefined) return '';
  if (typeof cell === 'number') return Number.isFinite(cell) ? String(cell) : '';
  if (typeof cell === 'boolean') return cell ? 'true' : 'false';
  // A leading apostrophe stops spreadsheets from running the cell as a formula.
  return FORMULA_START.test(cell) ? `'${cell}` : cell;
}

function quoted(text: string): string {
  return NEEDS_QUOTES.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CRLF line endings, no trailing newline. Number cells are never prefixed. */
export function toCsv(rows: CsvCell[][], opts: { bom?: boolean } = {}): string {
  const body = rows.map((row) => row.map((cell) => quoted(cellText(cell))).join(',')).join('\r\n');
  return opts.bom ? BOM + body : body;
}

function countOutsideQuotes(line: string, char: string): number {
  let inQuotes = false;
  let count = 0;
  for (const c of line) {
    if (c === '"') inQuotes = !inQuotes;
    else if (c === char && !inQuotes) count += 1;
  }
  return count;
}

/** Pasting from a spreadsheet gives tabs; CSV files give commas. Looks at the first non-empty line. */
export function detectDelimiter(text: string): '\t' | ',' {
  const firstLine = text.replace(/^﻿/, '').split(/\r\n|\n|\r/).find((line) => line.trim() !== '') ?? '';
  const tabs = countOutsideQuotes(firstLine, '\t');
  const commas = countOutsideQuotes(firstLine, ',');
  return tabs > 0 && tabs >= commas ? '\t' : ',';
}

export function parseDelimited(text: string, delimiter: '\t' | ',' | 'auto'): string[][] {
  const source = text.replace(/^﻿/, '');
  const sep = delimiter === 'auto' ? detectDelimiter(source) : delimiter;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const endField = () => {
    row.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  for (let i = 0; i < source.length; i += 1) {
    const c = source.charAt(i);
    if (inQuotes) {
      if (c !== '"') field += c;
      else if (source.charAt(i + 1) === '"') {
        field += '"';
        i += 1;
      } else inQuotes = false;
    } else if (c === '"' && field === '') {
      inQuotes = true;
    } else if (c === sep) {
      endField();
    } else if (c === '\r' || c === '\n') {
      if (c === '\r' && source.charAt(i + 1) === '\n') i += 1;
      endRow();
    } else {
      field += c;
    }
  }
  if (field !== '' || row.length > 0) endRow();

  while (rows.length > 0 && isBlankRow(rows[rows.length - 1])) rows.pop();
  return rows;
}

function isBlankRow(row: string[] | undefined): boolean {
  return row === undefined || row.every((cell) => cell === '');
}
