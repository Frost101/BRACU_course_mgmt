import { describe, expect, it } from 'vitest';
import { isValidEmail, normalizeCourseCode, normalizeEmail, normalizeSemester, normalizeStudentCode } from './students';

describe('normalizeStudentCode', () => {
  it('turns spreadsheet numbers into plain digits', () => {
    expect(normalizeStudentCode('2.1201253E7')).toBe('21201253');
    expect(normalizeStudentCode(2.1201253e7)).toBe('21201253');
    expect(normalizeStudentCode('21301293.0')).toBe('21301293');
    expect(normalizeStudentCode('21301293.00')).toBe('21301293');
    expect(normalizeStudentCode(21301293)).toBe('21301293');
    expect(normalizeStudentCode('2.1201253e+7')).toBe('21201253');
  });

  it('keeps 8 and 10 digit IDs and trims', () => {
    expect(normalizeStudentCode('1000054135')).toBe('1000054135');
    expect(normalizeStudentCode(1000054135)).toBe('1000054135');
    expect(normalizeStudentCode('  21301293 ')).toBe('21301293');
    expect(normalizeStudentCode('01234567')).toBe('01234567');
  });

  it('gives null for empty or non-finite input', () => {
    expect(normalizeStudentCode('')).toBeNull();
    expect(normalizeStudentCode('   ')).toBeNull();
    expect(normalizeStudentCode(Number.NaN)).toBeNull();
  });

  it('trims and uppercases other codes', () => {
    expect(normalizeStudentCode(' ab-12 ')).toBe('AB-12');
    expect(normalizeStudentCode('21301293.5')).toBe('21301293.5');
  });
});

describe('emails', () => {
  it('normalizes', () => {
    expect(normalizeEmail('  Test.User@Example.COM ')).toBe('test.user@example.com');
    expect(normalizeEmail('   ')).toBeNull();
    expect(normalizeEmail('')).toBeNull();
    expect(normalizeEmail(null)).toBeNull();
  });

  it('validates', () => {
    expect(isValidEmail('a@b.co')).toBe(true);
    expect(isValidEmail('test.user+tag@example.com')).toBe(true);
    for (const bad of ['', 'a', 'a@b', '@b.co', 'a@.', 'a b@c.de', 'a@b@c.de']) expect(isValidEmail(bad)).toBe(false);
    expect(isValidEmail(`${'a'.repeat(250)}@b.co`)).toBe(false);
  });
});

describe('normalizeCourseCode', () => {
  it('uppercases and removes spaces', () => {
    expect(normalizeCourseCode('cse 220')).toBe('CSE220');
    expect(normalizeCourseCode('  Cse220 ')).toBe('CSE220');
    expect(normalizeCourseCode('CSE  470')).toBe('CSE470');
  });
});

describe('normalizeSemester', () => {
  it('expands two digit years and fixes case', () => {
    expect(normalizeSemester('Fall 26')).toBe('Fall 2026');
    expect(normalizeSemester('fall 26')).toBe('Fall 2026');
    expect(normalizeSemester('SUMMER 2026')).toBe('Summer 2026');
    expect(normalizeSemester('spring2027')).toBe('Spring 2027');
    expect(normalizeSemester(' Spring  27 ')).toBe('Spring 2027');
    expect(normalizeSemester('Fall 2026')).toBe('Fall 2026');
  });

  it('accepts the year first', () => {
    expect(normalizeSemester('2026 fall')).toBe('Fall 2026');
  });

  it('returns the trimmed input when it cannot parse', () => {
    expect(normalizeSemester('  Winter 26 ')).toBe('Winter 26');
    expect(normalizeSemester('')).toBe('');
  });
});
