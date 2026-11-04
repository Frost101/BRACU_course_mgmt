import { describe, expect, it } from 'vitest';
import { fmt, fmtPercent, fmtSigned } from './format';

describe('fmt', () => {
  it('rounds half up and trims trailing zeros', () => {
    expect(fmt(2.675)).toBe('2.68');
    expect(fmt(4.375)).toBe('4.38');
    expect(fmt(13.5)).toBe('13.5');
    expect(fmt(20)).toBe('20');
    expect(fmt(100)).toBe('100');
    expect(fmt(0.1 + 0.2)).toBe('0.3');
    expect(fmt(10.004)).toBe('10');
    expect(fmt(-1.5)).toBe('-1.5');
  });

  it('honours the decimals argument', () => {
    expect(fmt(2.5, 0)).toBe('3');
    expect(fmt(100, 0)).toBe('100');
    expect(fmt(1.23456, 3)).toBe('1.235');
    expect(fmt(1.2, 3)).toBe('1.2');
  });

  it('gives an empty string for missing values and never prints -0', () => {
    expect(fmt(null)).toBe('');
    expect(fmt(undefined)).toBe('');
    expect(fmt(Number.NaN)).toBe('');
    expect(fmt(-0.001)).toBe('0');
    expect(fmt(0)).toBe('0');
  });
});

describe('fmtPercent', () => {
  it('shows one decimal at most', () => {
    expect(fmtPercent(55)).toBe('55%');
    expect(fmtPercent(26.5)).toBe('26.5%');
    expect(fmtPercent(33.333333)).toBe('33.3%');
    expect(fmtPercent(0)).toBe('0%');
    expect(fmtPercent(null)).toBe('');
  });
});

describe('fmtSigned', () => {
  it('adds a plus sign to positive numbers only', () => {
    expect(fmtSigned(2)).toBe('+2');
    expect(fmtSigned(-1.5)).toBe('-1.5');
    expect(fmtSigned(0)).toBe('0');
    expect(fmtSigned(0.004)).toBe('0');
    expect(fmtSigned(0.5)).toBe('+0.5');
    expect(fmtSigned(null)).toBe('');
  });
});
