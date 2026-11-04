import { describe, expect, it } from 'vitest';
import {
  buildImportRows,
  detectMapping,
  dropBlankRows,
  guessMapping,
  looksLikeHeader,
  mappingFromHeader,
  normalizeHeader,
} from './import-mapping';

describe('normalizeHeader', () => {
  it('lowercases and removes punctuation', () => {
    expect(normalizeHeader('  ID # ')).toBe('id');
    expect(normalizeHeader('Student_ID')).toBe('student id');
    expect(normalizeHeader('E-mail')).toBe('e mail');
    expect(normalizeHeader('Sl #')).toBe('sl');
  });
});

describe('mappingFromHeader', () => {
  it('maps the known headings', () => {
    expect(mappingFromHeader(['Sl #', 'ID #', 'Student Name', 'E-mail'])).toEqual({ serial: 0, id: 1, name: 2, email: 3 });
    expect(mappingFromHeader(['student_id', 'name', 'mail'])).toEqual({ id: 0, name: 1, email: 2, serial: null });
  });

  it('leaves unknown headings unmapped and uses a column once', () => {
    expect(mappingFromHeader(['ID', 'ID', 'Section'])).toEqual({ id: 0, name: null, email: null, serial: null });
  });
});

describe('detectMapping', () => {
  it('detects a header row', () => {
    const result = detectMapping([['ID', 'Name', 'Email'], ['24309999', 'Test Student', 'test.student@example.edu']]);
    expect(result.hasHeader).toBe(true);
    expect(result.mapping).toEqual({ id: 0, name: 1, email: 2, serial: null });
  });

  it('does not treat a data row as a header', () => {
    expect(looksLikeHeader(['24309999', 'Test Student', 'test.student@example.edu'])).toBe(false);
  });

  it('guesses columns from the content when there is no header', () => {
    const rows = [
      ['1', '24309999', 'Test Student', 'test.student@example.edu'],
      ['2', '24309998', 'Other Student', 'other.student@example.edu'],
    ];
    const result = detectMapping(rows);
    expect(result.hasHeader).toBe(false);
    expect(result.mapping).toEqual({ serial: 0, id: 1, name: 2, email: 3 });
  });

  it('guesses an ID and a name without an email', () => {
    const result = detectMapping([['24309999', 'Test Student'], ['24309998', 'Other Student']]);
    expect(result.mapping).toEqual({ id: 0, name: 1, email: null, serial: null });
  });

  it('accepts spreadsheet-mangled IDs', () => {
    expect(guessMapping([['2.4309999E7', 'Test Student'], ['24309998.0', 'Other Student']]).id).toBe(0);
  });
});

describe('buildImportRows', () => {
  const mapping = { id: 1, name: 2, email: 3, serial: 0 };

  it('builds rows and skips the header when asked', () => {
    const rows = [
      ['Sl', 'ID', 'Name', 'Email'],
      ['1', '24309999', ' Test Student ', 'test.student@example.edu'],
      ['x', '24309998', 'Other Student', ''],
    ];
    expect(buildImportRows(rows, mapping, true)).toEqual([
      { studentCode: '24309999', name: 'Test Student', email: 'test.student@example.edu', serial: 1 },
      { studentCode: '24309998', name: 'Other Student', email: null, serial: null },
    ]);
  });

  it('keeps the first row when there is no header and tolerates short rows', () => {
    expect(buildImportRows([['1', '24309999']], mapping, false)).toEqual([
      { studentCode: '24309999', name: '', email: null, serial: 1 },
    ]);
  });

  it('gives null for an unmapped column', () => {
    expect(buildImportRows([['24309999', 'Test Student']], { id: 0, name: 1, email: null, serial: null }, false)).toEqual([
      { studentCode: '24309999', name: 'Test Student', email: null, serial: null },
    ]);
  });
});

describe('dropBlankRows', () => {
  it('removes rows with only empty cells', () => {
    expect(dropBlankRows([['a', 'b'], ['', ' '], ['c', '']])).toEqual([['a', 'b'], ['c', '']]);
  });
});
