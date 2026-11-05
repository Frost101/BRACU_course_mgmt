import { describe, expect, it } from 'vitest';
import { insertAt, insertBlock } from './insert';

describe('insertAt', () => {
  it('inserts at the caret and replaces a selection', () => {
    expect(insertAt('Hi , bye', 3, 3, '{name}')).toEqual({ value: 'Hi {name}, bye', cursor: 9 });
    expect(insertAt('Hi XXX', 3, 6, '{name}')).toEqual({ value: 'Hi {name}', cursor: 9 });
  });

  it('clamps positions outside the text', () => {
    expect(insertAt('ab', 10, 20, 'c')).toEqual({ value: 'abc', cursor: 3 });
  });
});

describe('insertBlock', () => {
  it('sets the block apart with blank lines', () => {
    expect(insertBlock('Hello world', 5, 5, '{details}')).toEqual({ value: 'Hello\n\n{details}\n\n world', cursor: 16 });
  });

  it('adds nothing at the edges and only the missing line breaks elsewhere', () => {
    expect(insertBlock('', 0, 0, '{button}')).toEqual({ value: '{button}', cursor: 8 });
    expect(insertBlock('Hi\n\n', 4, 4, '{button}')).toEqual({ value: 'Hi\n\n{button}', cursor: 12 });
    expect(insertBlock('Hi\n', 3, 3, '{button}').value).toBe('Hi\n\n{button}');
    expect(insertBlock('Hi\n\nBye', 4, 4, '{button}').value).toBe('Hi\n\n{button}\n\nBye');
  });
});
