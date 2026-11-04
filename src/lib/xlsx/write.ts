import { strToU8, zipSync } from 'fflate';
import { parseISODate } from '../dates';

export type XlsxCell =
  | string
  | number
  | boolean
  | null
  | { date: string }
  | { value: string | number; bold?: boolean; numFmt?: '0.00' | '0%' };

export type XlsxSheet = { name: string; rows: XlsxCell[][]; colWidths?: number[]; merges?: string[] };

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const EXCEL_EPOCH_UTC = Date.UTC(1899, 11, 30);
const DAY_MS = 86_400_000;
const MAX_SHEET_NAME = 31;
const MERGE_REF = /^[A-Z]{1,3}[1-9]\d*:[A-Z]{1,3}[1-9]\d*$/;

// XML 1.0 forbids these code points even as character references.
const FORBIDDEN_XML_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

// cellXfs indexes in styles.xml. Bold variants follow the plain ones.
const STYLE = { plain: 0, bold: 1, date: 2, decimal: 3, percent: 4, boldDecimal: 5, boldPercent: 6 } as const;

export function escapeXml(text: string): string {
  return text
    .replace(FORBIDDEN_XML_CHARS, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** 0 gives 'A', 25 gives 'Z', 26 gives 'AA'. */
function columnName(index: number): string {
  let name = '';
  let n = index + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

function dateSerial(iso: string): number | null {
  const date = parseISODate(iso);
  return date === null ? null : (date.getTime() - EXCEL_EPOCH_UTC) / DAY_MS;
}

function styleFor(bold: boolean, numFmt: '0.00' | '0%' | undefined): number {
  if (numFmt === '0.00') return bold ? STYLE.boldDecimal : STYLE.decimal;
  if (numFmt === '0%') return bold ? STYLE.boldPercent : STYLE.percent;
  return bold ? STYLE.bold : STYLE.plain;
}

function textCell(ref: string, text: string, style: number): string {
  if (text === '') return '';
  const s = style === STYLE.plain ? '' : ` s="${style}"`;
  return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`;
}

function numberCell(ref: string, n: number, style: number): string {
  if (!Number.isFinite(n)) return '';
  const s = style === STYLE.plain ? '' : ` s="${style}"`;
  return `<c r="${ref}"${s}><v>${n}</v></c>`;
}

function cellXml(cell: XlsxCell, ref: string): string {
  if (cell === null) return '';
  if (typeof cell === 'string') return textCell(ref, cell, STYLE.plain);
  if (typeof cell === 'number') return numberCell(ref, cell, STYLE.plain);
  if (typeof cell === 'boolean') return `<c r="${ref}" t="b"><v>${cell ? 1 : 0}</v></c>`;
  if ('date' in cell) {
    const serial = dateSerial(cell.date);
    return serial === null ? '' : numberCell(ref, serial, STYLE.date);
  }
  const style = styleFor(cell.bold === true, typeof cell.value === 'number' ? cell.numFmt : undefined);
  return typeof cell.value === 'number'
    ? numberCell(ref, cell.value, style)
    : textCell(ref, cell.value, style);
}

function rowXml(cells: XlsxCell[], rowNumber: number): string {
  const xml = cells.map((cell, col) => cellXml(cell, `${columnName(col)}${rowNumber}`)).join('');
  return xml === '' ? '' : `<row r="${rowNumber}">${xml}</row>`;
}

function colsXml(widths: number[] | undefined): string {
  const cols = (widths ?? []).flatMap((width, i) =>
    Number.isFinite(width) && width > 0
      ? [`<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`]
      : [],
  );
  return cols.length === 0 ? '' : `<cols>${cols.join('')}</cols>`;
}

function mergesXml(merges: string[] | undefined): string {
  const valid = (merges ?? []).filter((ref) => MERGE_REF.test(ref));
  if (valid.length === 0) return '';
  const refs = valid.map((ref) => `<mergeCell ref="${ref}"/>`).join('');
  return `<mergeCells count="${valid.length}">${refs}</mergeCells>`;
}

function sheetXml(sheet: XlsxSheet): string {
  const rows = sheet.rows.map((cells, i) => rowXml(cells, i + 1)).join('');
  return (
    `${XML_HEADER}<worksheet xmlns="${NS_MAIN}">` +
    `${colsXml(sheet.colWidths)}<sheetData>${rows}</sheetData>${mergesXml(sheet.merges)}</worksheet>`
  );
}

/** Excel rejects [ ] : * ? / \ in names, empty names, duplicates (any case) and more than 31 chars. */
export function sanitizeSheetNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((raw) => {
    const base =
      raw
        .replace(FORBIDDEN_XML_CHARS, '')
        .replace(/[[\]:*?/\\]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^'+|'+$/g, '')
        .slice(0, MAX_SHEET_NAME)
        .trim() || 'Sheet';
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n += 1) {
      const suffix = ` (${n})`;
      name = base.slice(0, MAX_SHEET_NAME - suffix.length).trimEnd() + suffix;
    }
    used.add(name.toLowerCase());
    return name;
  });
}

const STYLES_XML =
  `${XML_HEADER}<styleSheet xmlns="${NS_MAIN}">` +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="7">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
  '<xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="2" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>' +
  '<xf numFmtId="9" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>' +
  '</cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  '</styleSheet>';

function contentTypesXml(sheetCount: number): string {
  const sheets = Array.from(
    { length: sheetCount },
    (_, i) =>
      `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
  ).join('');
  return (
    `${XML_HEADER}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    `${sheets}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`
  );
}

const ROOT_RELS_XML =
  `${XML_HEADER}<Relationships xmlns="${NS_PKG_REL}">` +
  `<Relationship Id="rId1" Type="${NS_REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

function workbookXml(names: string[]): string {
  const sheets = names
    .map((name, i) => `<sheet name="${escapeXml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join('');
  return `${XML_HEADER}<workbook xmlns="${NS_MAIN}" xmlns:r="${NS_REL}"><sheets>${sheets}</sheets></workbook>`;
}

function workbookRelsXml(sheetCount: number): string {
  const sheets = Array.from(
    { length: sheetCount },
    (_, i) => `<Relationship Id="rId${i + 1}" Type="${NS_REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
  ).join('');
  const styles = `<Relationship Id="rId${sheetCount + 1}" Type="${NS_REL}/styles" Target="styles.xml"/>`;
  return `${XML_HEADER}<Relationships xmlns="${NS_PKG_REL}">${sheets}${styles}</Relationships>`;
}

/** Builds a minimal .xlsx. Text is written as inline strings; formulas are never emitted. */
export function buildXlsx(sheets: XlsxSheet[]): Uint8Array {
  const list = sheets.length > 0 ? sheets : [{ name: 'Sheet1', rows: [] }];
  const names = sanitizeSheetNames(list.map((s) => s.name));

  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(contentTypesXml(list.length)),
    '_rels/.rels': strToU8(ROOT_RELS_XML),
    'xl/workbook.xml': strToU8(workbookXml(names)),
    'xl/_rels/workbook.xml.rels': strToU8(workbookRelsXml(list.length)),
    'xl/styles.xml': strToU8(STYLES_XML),
  };
  list.forEach((sheet, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(sheet));
  });
  // A fixed timestamp keeps the output identical for identical input.
  return zipSync(files, { mtime: new Date(2000, 0, 1) });
}
