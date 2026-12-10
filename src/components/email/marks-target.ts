// Pure helpers for the marks email card: what one choice in the picker sends.
import type { EmailComponentOption, EmailItemOption } from './types';

export type MarksTarget =
  | { kind: 'item'; item: EmailItemOption; published: boolean }
  | {
      kind: 'component';
      component: EmailComponentOption;
      /** Items in the email: published ones, and unpublished ones with marks (published before sending). */
      included: EmailItemOption[];
      toPublish: EmailItemOption[];
      /** Unpublished items without any mark. They stay hidden and are not in the email. */
      leftOut: EmailItemOption[];
    };

/** Picker values: 'c:<id>' for a whole component, 'i:<id>' for one item. */
export function targetValue(kind: 'component' | 'item', id: string): string {
  return `${kind === 'component' ? 'c' : 'i'}:${id}`;
}

export function resolveTarget(
  value: string,
  components: readonly EmailComponentOption[],
  items: readonly EmailItemOption[],
  publishedNow: ReadonlySet<string>,
): MarksTarget | null {
  const isPublished = (item: EmailItemOption) => item.published || publishedNow.has(item.id);
  const id = value.slice(2);
  if (value.startsWith('i:')) {
    const item = items.find((i) => i.id === id);
    return item ? { kind: 'item', item, published: isPublished(item) } : null;
  }
  if (!value.startsWith('c:')) return null;
  const component = components.find((c) => c.id === id);
  if (!component) return null;
  const own = items.filter((i) => i.componentId === component.id);
  return {
    kind: 'component',
    component,
    included: own.filter((i) => isPublished(i) || i.markedIds.length > 0),
    toPublish: own.filter((i) => !isPublished(i) && i.markedIds.length > 0),
    leftOut: own.filter((i) => !isPublished(i) && i.markedIds.length === 0),
  };
}

/** True when the student has a mark for the item, or for every regular item in the component email. */
export function hasEveryMark(target: MarksTarget): (enrollmentId: string) => boolean {
  const sets = (target.kind === 'item' ? [target.item] : target.included.filter((i) => i.kind === 'regular')).map(
    (item) => new Set(item.markedIds),
  );
  return (enrollmentId) => sets.every((set) => set.has(enrollmentId));
}

/** 'Q1', 'Q1 and Q2', 'Q1, Q2 and Q3'. Past five names, the count. */
export function nameList(names: readonly string[]): string {
  if (names.length > 5) return `${names.length} items`;
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1] ?? ''}`;
}
