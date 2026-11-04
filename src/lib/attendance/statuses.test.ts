import { describe, expect, it } from 'vitest';
import { DEFAULT_COURSE_SETTINGS } from '../settings/course-settings';
import { nextStatusKey, statusByCode, statusByKey } from './statuses';

const config = DEFAULT_COURSE_SETTINGS.attendance;

describe('statusByCode', () => {
  it('matches case-insensitively and ignores surrounding spaces', () => {
    expect(statusByCode(config, 'l')?.key).toBe('L');
    expect(statusByCode(config, ' S ')?.key).toBe('S');
    expect(statusByCode(config, '1')?.key).toBe('P');
    expect(statusByCode(config, '0')?.key).toBe('A');
  });

  it('returns null for blank or unknown codes', () => {
    expect(statusByCode(config, '')).toBeNull();
    expect(statusByCode(config, '  ')).toBeNull();
    expect(statusByCode(config, 'Z')).toBeNull();
  });
});

describe('statusByKey', () => {
  it('matches the exact key', () => {
    expect(statusByKey(config, 'A')?.label).toBe('Absent');
    expect(statusByKey(config, 'a')).toBeNull();
  });
});

describe('nextStatusKey', () => {
  it('starts at the first status and cycles in order', () => {
    expect(nextStatusKey(config, null)).toBe('P');
    expect(nextStatusKey(config, 'P')).toBe('A');
    expect(nextStatusKey(config, 'A')).toBe('L');
    expect(nextStatusKey(config, 'L')).toBe('S');
    expect(nextStatusKey(config, 'S')).toBe('P');
  });

  it('restarts at the first status for an unknown key', () => {
    expect(nextStatusKey(config, 'gone')).toBe('P');
  });
});
