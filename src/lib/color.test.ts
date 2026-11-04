import { describe, expect, it } from 'vitest';
import { isHexColor, readableTextColor } from './color';

describe('isHexColor', () => {
  it('accepts #RRGGBB only', () => {
    expect(isHexColor('#2E8B57')).toBe(true);
    expect(isHexColor('#2e8b57')).toBe(true);
    for (const bad of ['2E8B57', '#2E8B5', '#2E8B577', '#GGGGGG', 'red', '', '#fff']) expect(isHexColor(bad)).toBe(false);
  });
});

describe('readableTextColor', () => {
  it('uses black on light backgrounds and white on dark ones', () => {
    expect(readableTextColor('#FFFFFF')).toBe('#000000');
    expect(readableTextColor('#000000')).toBe('#FFFFFF');
    expect(readableTextColor('#D99A1E')).toBe('#000000');
    expect(readableTextColor('#2E8B57')).toBe('#000000');
    expect(readableTextColor('#1F2937')).toBe('#FFFFFF');
    expect(readableTextColor('#2563C0')).toBe('#FFFFFF');
    expect(readableTextColor('#ffff00')).toBe('#000000');
  });

  it('falls back to black for invalid input', () => {
    expect(readableTextColor('nope')).toBe('#000000');
  });
});
