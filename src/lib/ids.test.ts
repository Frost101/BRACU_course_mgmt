import { afterEach, describe, expect, it, vi } from 'vitest';
import { newId } from './ids';

describe('newId', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is 16 base62 characters', () => {
    for (let i = 0; i < 200; i++) expect(newId()).toMatch(/^[0-9A-Za-z]{16}$/);
  });

  it('does not repeat', () => {
    const ids = new Set(Array.from({ length: 5000 }, () => newId()));
    expect(ids.size).toBe(5000);
  });

  it('uses every symbol of the alphabet over many ids', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) for (const char of newId()) seen.add(char);
    expect(seen.size).toBe(62);
  });

  it('discards bytes that would bias the result', () => {
    // 248 is the first rejected byte (256 - 256 % 62). Bytes 248 to 255 must be skipped.
    const spy = vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation(<T extends ArrayBufferView | null>(array: T): T => {
      if (array instanceof Uint8Array) {
        const rejected = [255, 248, 250];
        array.forEach((_, index) => {
          array[index] = index < 3 ? (rejected[index] ?? 255) : index - 3;
        });
      }
      return array;
    });
    const id = newId();
    expect(spy).toHaveBeenCalled();
    expect(id).toBe('0123456789ABCDEF');
  });
});
