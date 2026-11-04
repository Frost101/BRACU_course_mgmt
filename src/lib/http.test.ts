import { describe, expect, it } from 'vitest';
import { courseFileStem, fileResponse, safeFilename } from './http';

describe('safeFilename', () => {
  it('keeps safe characters', () => {
    expect(safeFilename('grades_CSE220-17.v2.csv')).toBe('grades_CSE220-17.v2.csv');
  });

  it('replaces others and collapses repeats', () => {
    expect(safeFilename('a b/c\\d  e')).toBe('a_b_c_d_e');
    expect(safeFilename('x"; evil=1\r\n')).toBe('x_evil_1_');
  });

  it('removes leading dots and never returns an empty name', () => {
    expect(safeFilename('../../etc/passwd')).toBe('_.._etc_passwd');
    expect(safeFilename('.hidden')).toBe('hidden');
    expect(safeFilename('...')).toBe('download');
    expect(safeFilename('')).toBe('download');
  });

  it('replaces non-ASCII letters', () => {
    expect(safeFilename('ছাত্র.csv')).toBe('_.csv');
  });
});

describe('courseFileStem', () => {
  it('joins code, section and semester', () => {
    expect(courseFileStem({ code: 'CSE220', section: '17', semester: 'Fall 2026' })).toBe('CSE220-17-Fall-2026');
  });

  it('sanitizes each part', () => {
    expect(courseFileStem({ code: 'CSE 220', section: '1/2', semester: ' Fall  2026 ' })).toBe('CSE-220-1_2-Fall-2026');
  });
});

describe('fileResponse', () => {
  it('sets download headers for text', async () => {
    const response = fileResponse('a,b\n1,2\n', 'grades.csv', 'text/csv; charset=utf-8');
    expect(response.headers.get('Content-Type')).toBe('text/csv; charset=utf-8');
    expect(response.headers.get('Content-Disposition')).toBe(`attachment; filename="grades.csv"; filename*=UTF-8''grades.csv`);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(await response.text()).toBe('a,b\n1,2\n');
  });

  it('passes bytes through', async () => {
    const bytes = new Uint8Array([80, 75, 3, 4, 0, 255]);
    const response = fileResponse(bytes, 'sheet.xlsx', 'application/octet-stream');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
  });

  it('cannot be used for header injection', () => {
    const response = fileResponse('x', 'a"\r\nSet-Cookie: x=1.csv', 'text/csv');
    const disposition = response.headers.get('Content-Disposition') ?? '';
    expect(disposition).not.toMatch(/[\r\n]/);
    expect(disposition).toContain('filename="a_Set-Cookie_x_1.csv"');
    expect(disposition).toContain("filename*=UTF-8''a%22Set-Cookie%3A%20x%3D1.csv");
  });

  it('encodes non-ASCII names in filename* and an ASCII fallback', () => {
    const disposition = fileResponse('x', 'Résumé (1).csv', 'text/csv').headers.get('Content-Disposition');
    expect(disposition).toBe(`attachment; filename="R_sum_1_.csv"; filename*=UTF-8''R%C3%A9sum%C3%A9%20%281%29.csv`);
  });
});
