import { describe, expect, it } from 'vitest';
import { detectDelimiter, parseDelimited, toCsv } from './csv';

describe('toCsv', () => {
  it('joins rows with CRLF and has no trailing newline', () => {
    expect(toCsv([['a', 'b'], ['c', 'd']])).toBe('a,b\r\nc,d');
    expect(toCsv([])).toBe('');
  });

  it('writes numbers, booleans and blanks', () => {
    expect(toCsv([[1, 2.5, -3, true, false, null, undefined, '']])).toBe('1,2.5,-3,true,false,,,');
    expect(toCsv([[Number.NaN, Number.POSITIVE_INFINITY]])).toBe(',');
  });

  it('quotes cells with commas, quotes and line breaks', () => {
    expect(toCsv([['a,b', 'say "hi"', 'two\nlines', 'cr\rhere']])).toBe('"a,b","say ""hi""","two\nlines","cr\rhere"');
  });

  it('prefixes text that spreadsheets would run as a formula, but not numbers', () => {
    expect(toCsv([['=1+1', '+5', '-5', '@sum', '\tx', 'ok', 'a=b', -5, 5]])).toBe(
      "'=1+1,'+5,'-5,'@sum,'\tx,ok,a=b,-5,5",
    );
    expect(toCsv([['\rx']])).toBe('"\'\rx"');
  });

  it('guards before quoting', () => {
    expect(toCsv([['=a,b']])).toBe('"\'=a,b"');
  });

  it('adds a UTF-8 BOM on request', () => {
    expect(toCsv([['a']], { bom: true })).toBe('﻿a');
    expect(toCsv([['a']], { bom: false })).toBe('a');
  });
});

describe('detectDelimiter', () => {
  it('picks tab for pasted spreadsheet data and comma for CSV', () => {
    expect(detectDelimiter('ID\tName\n1\tA')).toBe('\t');
    expect(detectDelimiter('ID,Name\n1,A')).toBe(',');
    expect(detectDelimiter('')).toBe(',');
    expect(detectDelimiter('single')).toBe(',');
  });

  it('ignores delimiters inside quotes and looks at the first non-empty line', () => {
    expect(detectDelimiter('\n\n"a,b,c"\td\n')).toBe('\t');
    expect(detectDelimiter('"a\tb","c"\n')).toBe(',');
    expect(detectDelimiter('﻿ID\tName,Email')).toBe('\t');
  });

  it('prefers the more frequent delimiter of the header line', () => {
    expect(detectDelimiter('a,b,c,d\te')).toBe(',');
  });
});

describe('parseDelimited', () => {
  it('parses commas, quotes, escaped quotes and newlines inside quotes', () => {
    const text = 'a,"b,c","say ""hi""","two\nlines"\r\n1,2,3,4';
    expect(parseDelimited(text, ',')).toEqual([
      ['a', 'b,c', 'say "hi"', 'two\nlines'],
      ['1', '2', '3', '4'],
    ]);
  });

  it('handles CRLF, LF and CR line ends', () => {
    expect(parseDelimited('a,b\r\nc,d\ne,f\rg,h', ',')).toEqual([['a', 'b'], ['c', 'd'], ['e', 'f'], ['g', 'h']]);
  });

  it('strips a BOM', () => {
    expect(parseDelimited('﻿ID,Name\n1,A', ',')).toEqual([['ID', 'Name'], ['1', 'A']]);
  });

  it('drops trailing empty lines but keeps inner ones and empty cells', () => {
    expect(parseDelimited('a,b\n\n,\n\n\n', ',')).toEqual([['a', 'b']]);
    expect(parseDelimited('a,,c\n\nd,e,f\n', ',')).toEqual([['a', '', 'c'], [''], ['d', 'e', 'f']]);
    expect(parseDelimited('', ',')).toEqual([]);
    expect(parseDelimited('\n\n', ',')).toEqual([]);
  });

  it('parses tabs and detects the delimiter in auto mode', () => {
    expect(parseDelimited('ID\tName\n1\tLee, Pat', '\t')).toEqual([['ID', 'Name'], ['1', 'Lee, Pat']]);
    expect(parseDelimited('ID\tName\n1\tLee, Pat', 'auto')).toEqual([['ID', 'Name'], ['1', 'Lee, Pat']]);
    expect(parseDelimited('ID,Name\n1,A', 'auto')).toEqual([['ID', 'Name'], ['1', 'A']]);
  });

  it('keeps a quote that appears in the middle of an unquoted cell', () => {
    expect(parseDelimited('5" pipe,x', ',')).toEqual([['5" pipe', 'x']]);
  });

  it('keeps a final cell without a line break and a trailing delimiter', () => {
    expect(parseDelimited('a,b', ',')).toEqual([['a', 'b']]);
    expect(parseDelimited('a,b,', ',')).toEqual([['a', 'b', '']]);
  });

  it('round-trips toCsv output', () => {
    const rows = [
      ['ID', 'Name', 'Note'],
      ['21300001', 'Lee, Pat', 'said "hi"'],
      ['21300002', 'Sam', 'line one\nline two'],
      ['21300003', 'Kim', 'tab\there'],
    ];
    expect(parseDelimited(toCsv(rows, { bom: true }), ',')).toEqual(rows);
    expect(parseDelimited(toCsv(rows), 'auto')).toEqual(rows);
  });
});
