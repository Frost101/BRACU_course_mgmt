import { describe, expect, it } from 'vitest';
import { DEFAULT_COURSE_SETTINGS } from '@/lib/settings/course-settings';
import { cycleStatus, matchesStudent, splitStudentCode, typeCode } from './keys';

const config = DEFAULT_COURSE_SETTINGS.attendance;

describe('typeCode', () => {
  it('matches a single character code ignoring case', () => {
    expect(typeCode(config, '', 'l').status?.key).toBe('L');
    expect(typeCode(config, '', '1').status?.key).toBe('P');
    expect(typeCode(config, '', '0').status?.key).toBe('A');
  });

  it('ignores keys that match nothing', () => {
    expect(typeCode(config, '', 'x')).toEqual({ status: null, buffer: '' });
  });

  it('waits on a prefix of a longer code', () => {
    const custom = { statuses: [{ ...config.statuses[0]!, key: 'EX', code: 'EX' }, ...config.statuses.slice(1)] };
    const first = typeCode(custom, '', 'e');
    expect(first).toEqual({ status: null, buffer: 'e' });
    expect(typeCode(custom, first.buffer, 'x').status?.key).toBe('EX');
  });
});

describe('cycleStatus', () => {
  it('goes from unmarked through every status and back to unmarked', () => {
    const seen: Array<string | null> = [];
    let key: string | null = null;
    for (let i = 0; i < 5; i += 1) {
      key = cycleStatus(config, key);
      seen.push(key);
    }
    expect(seen).toEqual(['P', 'A', 'L', 'S', null]);
  });

  it('starts over on an unknown key', () => {
    expect(cycleStatus(config, 'ZZ')).toBe('P');
  });
});

describe('matchesStudent', () => {
  const maya = { name: 'Maya Rahman', code: '24301102' };
  it('matches ID digits anywhere', () => {
    expect(matchesStudent(maya, '102')).toBe(true);
    expect(matchesStudent(maya, '9999')).toBe(false);
  });
  it('matches name words in any order', () => {
    expect(matchesStudent(maya, 'rahman maya')).toBe(true);
    expect(matchesStudent(maya, 'MAY')).toBe(true);
    expect(matchesStudent(maya, 'omar')).toBe(false);
  });
  it('shows everyone for a blank query', () => {
    expect(matchesStudent(maya, '  ')).toBe(true);
  });
});

describe('splitStudentCode', () => {
  it('emphasizes the last three digits', () => {
    expect(splitStudentCode('24301102')).toEqual({ head: '24301', tail: '102' });
    expect(splitStudentCode('12')).toEqual({ head: '', tail: '12' });
  });
});
