import { describe, expect, it } from 'vitest';
import { attendanceSettingsSchema, DEFAULT_COURSE_SETTINGS } from '@/lib/settings/course-settings';
import { createAssistantSchema, parseDecimal, parseNumberList, splitSemester, summarizeIssues } from './settings';

describe('parseNumberList', () => {
  it('reads commas, spaces and semicolons', () => {
    expect(parseNumberList('97, 99.5;100')).toEqual([97, 99.5, 100]);
    expect(parseNumberList('')).toEqual([]);
  });
  it('rejects anything that is not a plain number', () => {
    expect(parseNumberList('97, abc')).toBeNull();
    expect(parseNumberList('-5')).toBeNull();
  });
});

describe('parseDecimal', () => {
  it('accepts plain decimals only', () => {
    expect(parseDecimal(' 0.25 ')).toBe(0.25);
    expect(parseDecimal('70')).toBe(70);
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('1e3')).toBeNull();
    expect(parseDecimal('1,5')).toBeNull();
  });
});

describe('splitSemester', () => {
  it('splits a stored semester', () => {
    expect(splitSemester('Summer 2027', '2026')).toEqual({ season: 'Summer', year: '2027' });
  });
  it('falls back for an odd value', () => {
    expect(splitSemester('2026-A', '2026')).toEqual({ season: 'Fall', year: '2026' });
  });
});

describe('summarizeIssues', () => {
  it('keys the first message by the path of the field', () => {
    const value = structuredClone(DEFAULT_COURSE_SETTINGS.attendance);
    const second = value.statuses[1];
    if (!second) throw new Error('missing status');
    second.code = '1';
    const parsed = attendanceSettingsSchema.safeParse(value);
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    const summary = summarizeIssues(parsed.error);
    expect(summary.message).toBe('Check the highlighted fields.');
    expect(summary.fieldErrors['statuses.1.code']).toBe('Codes must be unique.');
  });
});

describe('createAssistantSchema', () => {
  it('lowercases and trims the email', () => {
    const parsed = createAssistantSchema.parse({ name: ' Ayesha Khan ', email: '  Ayesha@Example.TEST ', sendEmail: false });
    expect(parsed).toEqual({ name: 'Ayesha Khan', email: 'ayesha@example.test', sendEmail: false });
  });
  it('rejects a bad email', () => {
    expect(createAssistantSchema.safeParse({ name: 'A', email: 'nope', sendEmail: false }).success).toBe(false);
  });
});
