import { describe, expect, it } from 'vitest';
import { addDays, formatDateLong, formatDateShort, formatDateTime, isISODate, parseISODate, todayISO, weekdayOf } from './dates';

describe('isISODate and parseISODate', () => {
  it('accepts real calendar dates only', () => {
    expect(isISODate('2026-10-04')).toBe(true);
    expect(isISODate('2028-02-29')).toBe(true);
    for (const bad of ['2026-02-30', '2027-02-29', '2026-13-01', '2026-00-10', '2026-10-4', '04/10/2026', '', '2026-10-04T00:00']) {
      expect(isISODate(bad)).toBe(false);
    }
  });

  it('parses as a UTC calendar date', () => {
    expect(parseISODate('2026-10-04')?.toISOString()).toBe('2026-10-04T00:00:00.000Z');
    expect(parseISODate('nope')).toBeNull();
  });
});

describe('todayISO', () => {
  it('uses the calendar date in the given zone', () => {
    const instant = Date.UTC(2026, 9, 3, 20, 0); // 20:00 UTC on 3 Oct is 02:00 on 4 Oct in Dhaka
    expect(todayISO('Asia/Dhaka', instant)).toBe('2026-10-04');
    expect(todayISO('UTC', instant)).toBe('2026-10-03');
    expect(todayISO('America/Los_Angeles', instant)).toBe('2026-10-03');
  });

  it('falls back to UTC for an unknown zone', () => {
    expect(todayISO('Not/AZone', Date.UTC(2026, 9, 3, 20, 0))).toBe('2026-10-03');
  });
});

describe('formatting', () => {
  it('formats short and long dates without touching the local zone', () => {
    expect(formatDateShort('2026-10-04')).toBe('04 Oct');
    expect(formatDateShort('2026-01-31')).toBe('31 Jan');
    expect(formatDateLong('2026-10-04')).toBe('Sun, 04 Oct 2026');
    expect(formatDateLong('2026-12-31')).toBe('Thu, 31 Dec 2026');
  });

  it('returns malformed dates unchanged', () => {
    expect(formatDateShort('soon')).toBe('soon');
    expect(formatDateLong('2026-02-30')).toBe('2026-02-30');
  });

  it('formats date and time in the given zone', () => {
    expect(formatDateTime(Date.UTC(2026, 9, 4, 9, 15), 'Asia/Dhaka')).toBe('04 Oct 2026, 3:15 PM');
    expect(formatDateTime(Date.UTC(2026, 9, 4, 9, 15), 'UTC')).toBe('04 Oct 2026, 9:15 AM');
    expect(formatDateTime(Date.UTC(2026, 9, 4, 0, 5), 'UTC')).toBe('04 Oct 2026, 12:05 AM');
    expect(formatDateTime(Date.UTC(2026, 9, 4, 12, 0), 'UTC')).toBe('04 Oct 2026, 12:00 PM');
  });
});

describe('addDays and weekdayOf', () => {
  it('adds days across month, year and leap boundaries', () => {
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-10-04', 7)).toBe('2026-10-11');
    expect(addDays('2026-10-04', 0)).toBe('2026-10-04');
  });

  it('returns the weekday with 0 as Sunday', () => {
    expect(weekdayOf('2026-10-04')).toBe(0);
    expect(weekdayOf('2026-10-05')).toBe(1);
    expect(weekdayOf('2026-10-10')).toBe(6);
  });

  it('throws on a malformed date', () => {
    expect(() => addDays('nope', 1)).toThrow(RangeError);
    expect(() => weekdayOf('2026-02-30')).toThrow(RangeError);
  });
});
