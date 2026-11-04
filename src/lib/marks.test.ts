import { describe, expect, it } from 'vitest';
import { parseMark } from './marks';

describe('parseMark', () => {
  it('accepts numbers with up to 2 decimals and surrounding spaces', () => {
    expect(parseMark('12', 20)).toEqual({ ok: true, value: 12 });
    expect(parseMark(' 7.5 ', 20)).toEqual({ ok: true, value: 7.5 });
    expect(parseMark('0', 20)).toEqual({ ok: true, value: 0 });
    expect(parseMark('18.25', 20)).toEqual({ ok: true, value: 18.25 });
    expect(parseMark('20', 20)).toEqual({ ok: true, value: 20 });
    expect(parseMark('007', 20)).toEqual({ ok: true, value: 7 });
  });

  it('treats an empty cell as no mark', () => {
    expect(parseMark('', 20)).toEqual({ ok: true, value: null });
    expect(parseMark('   ', 20)).toEqual({ ok: true, value: null });
  });

  it('rejects values above the maximum', () => {
    expect(parseMark('20.01', 20)).toEqual({ ok: false, error: 'The maximum is 20.' });
    expect(parseMark('13', 12.5)).toEqual({ ok: false, error: 'The maximum is 12.5.' });
  });

  it('rejects negatives, 3 or more decimals and other text with short messages', () => {
    expect(parseMark('-1', 20)).toEqual({ ok: false, error: 'Marks cannot be negative.' });
    expect(parseMark('1.234', 20)).toEqual({ ok: false, error: 'Use at most 2 decimals.' });
    expect(parseMark('7,5', 20)).toEqual({ ok: false, error: 'Use a dot for decimals.' });
    for (const bad of ['abc', '1e1', '+5', '.5', '5.', '1 2', '1/2', '5%', 'NaN', 'Infinity']) {
      expect(parseMark(bad, 20)).toEqual({ ok: false, error: 'Enter a number.' });
    }
  });
});
