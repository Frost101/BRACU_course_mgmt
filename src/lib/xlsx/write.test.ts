import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { buildXlsx, escapeXml, sanitizeSheetNames, type XlsxSheet } from './write';

function open(sheets: XlsxSheet[]): Record<string, string> {
  const files = unzipSync(buildXlsx(sheets));
  return Object.fromEntries(Object.entries(files).map(([name, data]) => [name, strFromU8(data)]));
}

function sheet1(rows: XlsxSheet['rows'], extra: Partial<XlsxSheet> = {}): string {
  const xml = open([{ name: 'Data', rows, ...extra }])['xl/worksheets/sheet1.xml'];
  if (xml === undefined) throw new Error('sheet1.xml is missing');
  return xml;
}

describe('package layout', () => {
  it('contains the parts of a minimal workbook', () => {
    const files = open([{ name: 'One', rows: [] }, { name: 'Two', rows: [] }]);
    expect(Object.keys(files).sort()).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/workbook.xml',
      'xl/worksheets/sheet1.xml',
      'xl/worksheets/sheet2.xml',
    ]);
    expect(files['[Content_Types].xml']).toContain('/xl/worksheets/sheet2.xml');
    expect(files['_rels/.rels']).toContain('Target="xl/workbook.xml"');
    expect(files['xl/workbook.xml']).toContain('<sheet name="One" sheetId="1" r:id="rId1"/><sheet name="Two" sheetId="2" r:id="rId2"/>');
    expect(files['xl/_rels/workbook.xml.rels']).toContain('Id="rId3"');
    expect(files['xl/_rels/workbook.xml.rels']).toContain('Target="styles.xml"');
  });

  it('writes a sheet even when given none', () => {
    expect(open([])['xl/worksheets/sheet1.xml']).toContain('<sheetData></sheetData>');
  });

  it('produces identical bytes for identical input', () => {
    const sheets = [{ name: 'A', rows: [['x', 1]] }];
    expect(Array.from(buildXlsx(sheets))).toEqual(Array.from(buildXlsx(sheets)));
  });
});

describe('cells', () => {
  it('writes text as inline strings with XML escaping', () => {
    const xml = sheet1([[`A & B < C > "D" 'E'`]]);
    expect(xml).toContain('<c r="A1" t="inlineStr"><is><t xml:space="preserve">A &amp; B &lt; C &gt; &quot;D&quot; &apos;E&apos;</t></is></c>');
  });

  it('removes characters that XML 1.0 forbids but keeps tab, newline and unicode text', () => {
    const dirty = `a\u0000b\u0001c\u0008d\u000Be\u000Cf\u000Eg\u001Fh￾i￿j\uD800k\uDC00l\tm\nné\u{1F600}`;
    const xml = sheet1([[dirty]]);
    expect(xml).toContain('>abcdefghijkl\tm\nné\u{1F600}</t>');
  });

  it('escapes ampersands in the removed-character helper too', () => {
    expect(escapeXml('x\u0001&')).toBe('x&amp;');
  });

  it('never writes formulas', () => {
    const xml = sheet1([['=SUM(A1:A2)', '+1+1', '@x']]);
    expect(xml).not.toContain('<f>');
    expect(xml).toContain('>=SUM(A1:A2)</t>');
  });

  it('writes numbers in <v>', () => {
    const xml = sheet1([[12.5, 0, -3, 1e-7]]);
    expect(xml).toContain('<c r="A1"><v>12.5</v></c>');
    expect(xml).toContain('<c r="B1"><v>0</v></c>');
    expect(xml).toContain('<c r="C1"><v>-3</v></c>');
    expect(xml).toContain('<c r="D1"><v>1e-7</v></c>');
  });

  it('writes booleans with t="b"', () => {
    const xml = sheet1([[true, false]]);
    expect(xml).toContain('<c r="A1" t="b"><v>1</v></c>');
    expect(xml).toContain('<c r="B1" t="b"><v>0</v></c>');
  });

  it('skips null, empty text and non-finite numbers but keeps column positions', () => {
    const xml = sheet1([[null, '', 'x', Number.NaN, 5]]);
    expect(xml).not.toContain('r="A1"');
    expect(xml).not.toContain('r="B1"');
    expect(xml).not.toContain('r="D1"');
    expect(xml).toContain('r="C1"');
    expect(xml).toContain('r="E1"');
  });

  it('numbers rows from 1 and skips empty rows', () => {
    const xml = sheet1([['a'], [], [null], ['d']]);
    expect(xml).toContain('<row r="1">');
    expect(xml).not.toContain('<row r="2">');
    expect(xml).not.toContain('<row r="3">');
    expect(xml).toContain('<row r="4">');
  });

  it('names columns past Z', () => {
    const row: XlsxSheet['rows'][number] = Array.from({ length: 28 }, (_, i) => (i === 25 || i === 26 || i === 27 ? `c${i}` : null));
    const xml = sheet1([row]);
    expect(xml).toContain('r="Z1"');
    expect(xml).toContain('r="AA1"');
    expect(xml).toContain('r="AB1"');
  });
});

describe('dates and styles', () => {
  it('writes a date as an Excel serial with the date style', () => {
    const xml = sheet1([[{ date: '2026-06-14' }]]);
    expect(xml).toContain('<c r="A1" s="2"><v>46187</v></c>');
  });

  it('computes serials in UTC and skips invalid dates', () => {
    const xml = sheet1([[{ date: '1900-01-01' }, { date: '1899-12-30' }, { date: '2026-02-30' }]]);
    expect(xml).toContain('<c r="A1" s="2"><v>2</v></c>');
    expect(xml).toContain('<c r="B1" s="2"><v>0</v></c>');
    expect(xml).not.toContain('r="C1"');
  });

  it('declares the built-in date, 0.00 and 0% formats and a bold font', () => {
    const styles = open([{ name: 'S', rows: [] }])['xl/styles.xml'] ?? '';
    expect(styles).toContain('<cellXfs count="7">');
    expect(styles).toContain('numFmtId="14"');
    expect(styles).toContain('numFmtId="2"');
    expect(styles).toContain('numFmtId="9"');
    expect(styles).toContain('<font><b/>');
  });

  it('maps bold and number formats to cellXfs indexes', () => {
    const xml = sheet1([
      [
        { value: 'Total', bold: true },
        { value: 4.5, numFmt: '0.00' },
        { value: 0.55, numFmt: '0%' },
        { value: 7, bold: true, numFmt: '0.00' },
        { value: 0.5, bold: true, numFmt: '0%' },
        { value: 3 },
        { value: 'plain' },
        { value: 'text', numFmt: '0.00' },
      ],
    ]);
    expect(xml).toContain('<c r="A1" t="inlineStr" s="1">');
    expect(xml).toContain('<c r="B1" s="3"><v>4.5</v></c>');
    expect(xml).toContain('<c r="C1" s="4"><v>0.55</v></c>');
    expect(xml).toContain('<c r="D1" s="5"><v>7</v></c>');
    expect(xml).toContain('<c r="E1" s="6"><v>0.5</v></c>');
    expect(xml).toContain('<c r="F1"><v>3</v></c>');
    expect(xml).toContain('<c r="G1" t="inlineStr"><is>');
    expect(xml).toContain('<c r="H1" t="inlineStr"><is>');
  });
});

describe('layout', () => {
  it('writes column widths and merges, and drops invalid merge refs', () => {
    const xml = sheet1([['title']], { colWidths: [12, 0, 30.5], merges: ['A1:C1', 'bad', 'A0:B1', 'D2:E3'] });
    expect(xml).toContain('<cols><col min="1" max="1" width="12" customWidth="1"/><col min="3" max="3" width="30.5" customWidth="1"/></cols>');
    expect(xml).toContain('<mergeCells count="2"><mergeCell ref="A1:C1"/><mergeCell ref="D2:E3"/></mergeCells>');
    expect(xml.indexOf('<cols>')).toBeLessThan(xml.indexOf('<sheetData>'));
    expect(xml.indexOf('</sheetData>')).toBeLessThan(xml.indexOf('<mergeCells'));
  });

  it('omits cols and mergeCells when there are none', () => {
    const xml = sheet1([['a']]);
    expect(xml).not.toContain('<cols>');
    expect(xml).not.toContain('<mergeCells');
  });
});

describe('sheet names', () => {
  it('sanitizes, truncates and makes names unique', () => {
    expect(sanitizeSheetNames(['Grades: A/B?', 'grades a b', 'x'.repeat(40), '', '[x]', "'quoted'", 'a\\b*c'])).toEqual([
      'Grades A B',
      'grades a b (2)',
      'x'.repeat(31),
      'Sheet',
      'x',
      'quoted',
      'a b c',
    ]);
  });

  it('keeps unique names within 31 characters', () => {
    const long = 'y'.repeat(40);
    const names = sanitizeSheetNames([long, long, long]);
    expect(names).toEqual(['y'.repeat(31), `${'y'.repeat(27)} (2)`, `${'y'.repeat(27)} (3)`]);
    expect(names.every((n) => n.length <= 31)).toBe(true);
  });

  it('writes sanitized, escaped names into the workbook', () => {
    const files = open([{ name: 'Q&A [1]', rows: [] }]);
    expect(files['xl/workbook.xml']).toContain('<sheet name="Q&amp;A 1" ');
  });
});
