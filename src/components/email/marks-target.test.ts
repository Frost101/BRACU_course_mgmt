import { describe, expect, it } from 'vitest';
import { hasEveryMark, nameList, resolveTarget, targetValue } from './marks-target';
import type { EmailComponentOption, EmailItemOption } from './types';

const components: EmailComponentOption[] = [
  { id: 'mid', name: 'Midterm' },
  { id: 'quiz', name: 'Quiz' },
];

function item(id: string, componentId: string, over: Partial<EmailItemOption> = {}): EmailItemOption {
  return { id, name: id.toUpperCase(), componentId, componentName: componentId, kind: 'regular', published: true, markedIds: ['a', 'b'], ...over };
}

const items: EmailItemOption[] = [
  item('q1', 'mid'),
  item('q2', 'mid', { published: false }),
  item('q3', 'mid', { published: false, markedIds: [] }),
  item('grace', 'mid', { kind: 'bonus', markedIds: ['a'] }),
  item('quiz1', 'quiz', { markedIds: ['a'] }),
];

describe('resolveTarget', () => {
  it('splits a component into items to send, to publish first and to leave out', () => {
    const target = resolveTarget(targetValue('component', 'mid'), components, items, new Set());
    expect(target?.kind).toBe('component');
    if (target?.kind !== 'component') return;
    expect(target.included.map((i) => i.id)).toEqual(['q1', 'q2', 'grace']);
    expect(target.toPublish.map((i) => i.id)).toEqual(['q2']);
    expect(target.leftOut.map((i) => i.id)).toEqual(['q3']);
  });

  it('counts an item published on this page as published', () => {
    const target = resolveTarget('c:mid', components, items, new Set(['q2']));
    expect(target?.kind === 'component' && target.toPublish).toEqual([]);
    expect(resolveTarget('i:q2', components, items, new Set(['q2']))).toMatchObject({ kind: 'item', published: true });
  });

  it('returns null for an unknown value', () => {
    expect(resolveTarget('c:gone', components, items, new Set())).toBeNull();
    expect(resolveTarget('i:gone', components, items, new Set())).toBeNull();
    expect(resolveTarget('mid', components, items, new Set())).toBeNull();
  });
});

describe('hasEveryMark', () => {
  it('needs every regular item of the component, not the bonus ones', () => {
    const target = resolveTarget('c:mid', components, items, new Set());
    if (target === null) throw new Error('missing');
    const check = hasEveryMark(target);
    expect(check('a')).toBe(true);
    expect(check('b')).toBe(true); // no grace mark, which is fine
    expect(check('c')).toBe(false);
  });

  it('checks the one item for an item target', () => {
    const target = resolveTarget('i:quiz1', components, items, new Set());
    if (target === null) throw new Error('missing');
    expect(hasEveryMark(target)('a')).toBe(true);
    expect(hasEveryMark(target)('b')).toBe(false);
  });
});

describe('nameList', () => {
  it('joins names in plain English and counts long lists', () => {
    expect(nameList([])).toBe('');
    expect(nameList(['Q1'])).toBe('Q1');
    expect(nameList(['Q1', 'Q2'])).toBe('Q1 and Q2');
    expect(nameList(['Q1', 'Q2', 'Q3'])).toBe('Q1, Q2 and Q3');
    expect(nameList(['1', '2', '3', '4', '5', '6'])).toBe('6 items');
  });
});
