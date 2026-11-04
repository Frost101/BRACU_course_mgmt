import { describe, expect, it } from 'vitest';
import { chunkList, credentialsCsv } from './credentials-csv';

describe('chunkList', () => {
  it('splits into parts of at most the size', () => {
    expect(chunkList([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunkList([], 10)).toEqual([]);
  });
});

describe('credentialsCsv', () => {
  it('writes a header, a BOM and quotes cells that need it', () => {
    const csv = credentialsCsv([
      { studentCode: '24309999', name: 'Student, Test', email: null, password: 'abcde-23456' },
    ]);
    expect(csv).toBe('﻿ID,Name,Email,Password\r\n24309999,"Student, Test",,abcde-23456');
  });
});
