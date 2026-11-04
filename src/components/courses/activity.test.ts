import { describe, expect, it } from 'vitest';
import { activityLabel, activitySummary } from './activity';

describe('activityLabel', () => {
  it('uses known labels', () => {
    expect(activityLabel('course.create')).toBe('Course created');
  });
  it('falls back to sentence case', () => {
    expect(activityLabel('portal.invite_sent')).toBe('Portal invite sent');
    expect(activityLabel('thing')).toBe('Thing');
    expect(activityLabel('')).toBe('Activity');
  });
});

describe('activitySummary', () => {
  it('turns a JSON object into pairs and skips nested values', () => {
    expect(activitySummary('{"code":"CSE220","newStudents":3,"list":[1,2]}')).toBe('code CSE220, new students 3');
  });
  it('summarizes course creation as counts', () => {
    expect(activitySummary('{"code":"CSE220","students":36,"components":5,"items":16,"sessions":0}', 'course.create')).toBe('36 students, 5 components, 16 items');
    expect(activitySummary('{"code":"X","students":0}', 'course.create')).toBe('Empty course');
  });
  it('shows at most four pairs', () => {
    expect(activitySummary('{"a":1,"b":2,"c":3,"d":4,"e":5}')).toBe('a 1, b 2, c 3, d 4');
  });
  it('counts array entries', () => {
    expect(activitySummary('[{"a":1},{"a":2}]')).toBe('2 changes');
    expect(activitySummary('[{"a":1}]')).toBe('1 change');
  });
  it('collapses whitespace and trims long text', () => {
    expect(activitySummary('a\n  b')).toBe('a b');
    const long = activitySummary('x'.repeat(300));
    expect(long.length).toBeLessThanOrEqual(110);
    expect(long.endsWith('...')).toBe(true);
  });
  it('keeps broken JSON as text', () => {
    expect(activitySummary('{oops')).toBe('{oops');
  });
});
