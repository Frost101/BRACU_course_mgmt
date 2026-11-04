'use server';

import { and, count, eq, gt, inArray, max } from 'drizzle-orm';
import { getDb, type Db } from '@/lib/db';
import { runBatch, type Stmt } from '@/lib/db/writes';
import { deleteComponentStmts, deleteItemStmts } from '@/lib/db/deletes';
import { adjustments, components, items, marks } from '@/lib/db/schema';
import { auditStmt } from '@/lib/audit';
import { newId } from '@/lib/ids';
import { fail, ok } from '@/lib/result';
import {
  createComponentSchema,
  createItemSchema,
  deleteComponentSchema,
  deleteItemSchema,
  moveComponentSchema,
  moveItemSchema,
  setComponentPublishedSchema,
  setItemPublishedSchema,
  updateComponentSchema,
  updateItemSchema,
} from '@/lib/validation/assessments';
import { courseAction } from '@/server/action-kit';
import { assertCourseRefs } from '@/server/scope';

const NOT_FOUND = 'Not found.';
const BONUS_NEEDS_SUM = 'Bonus items are only allowed in a Total of marks component.';
const BONUS_NEEDS_REGULAR = 'Add a regular item before a bonus item.';

type ComponentLookup = typeof components.$inferSelect;
type ItemLookup = typeof items.$inferSelect;

async function loadComponent(db: Db, courseId: string, componentId: string): Promise<ComponentLookup | null> {
  const rows = await db
    .select()
    .from(components)
    .where(and(eq(components.courseId, courseId), eq(components.id, componentId)))
    .limit(1);
  return rows[0] ?? null;
}

async function loadItem(db: Db, courseId: string, itemId: string): Promise<ItemLookup | null> {
  const rows = await db
    .select()
    .from(items)
    .where(and(eq(items.courseId, courseId), eq(items.id, itemId)))
    .limit(1);
  return rows[0] ?? null;
}

async function itemsOfComponent(db: Db, courseId: string, componentId: string): Promise<ItemLookup[]> {
  return db
    .select()
    .from(items)
    .where(and(eq(items.courseId, courseId), eq(items.componentId, componentId)))
    .orderBy(items.position, items.createdAt, items.id);
}

function countKind(list: readonly ItemLookup[], kind: 'regular' | 'bonus', exceptId?: string): number {
  return list.filter((item) => item.kind === kind && item.id !== exceptId).length;
}

/** Swaps one entry with its neighbour and returns the ids whose position changed. */
function reorder<T extends { id: string }>(
  list: readonly T[],
  id: string,
  direction: 'up' | 'down',
): Array<{ id: string; position: number }> | null {
  const index = list.findIndex((entry) => entry.id === id);
  const target = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || target < 0 || target >= list.length) return null;
  const order = list.map((entry) => entry.id);
  const a = order[index];
  const b = order[target];
  if (a === undefined || b === undefined) return null;
  order[index] = b;
  order[target] = a;
  return order.map((entryId, position) => ({ id: entryId, position }));
}

export const createComponent = courseAction('manage', createComponentSchema, async ({ input, staff }) => {
  const db = getDb();
  const [top] = await db
    .select({ top: max(components.position) })
    .from(components)
    .where(eq(components.courseId, input.courseId));
  const id = newId();
  await runBatch(db, [
    db.insert(components).values({
      id,
      courseId: input.courseId,
      name: input.name,
      weight: input.weight,
      aggregation: input.aggregation,
      bestN: input.bestN,
      capAtWeight: input.capAtWeight,
      decimals: input.decimals,
      position: (top?.top ?? -1) + 1,
    }),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'component.create',
      summary: JSON.stringify({ component: input.name, weight: input.weight }),
    }),
  ]);
  return ok({ componentId: id });
});

export const updateComponent = courseAction('manage', updateComponentSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, { componentIds: [input.componentId] }))) return fail(NOT_FOUND);
  const db = getDb();
  const current = await loadComponent(db, input.courseId, input.componentId);
  if (!current) return fail(NOT_FOUND);
  if (input.aggregation !== 'sum') {
    const own = await itemsOfComponent(db, input.courseId, input.componentId);
    if (countKind(own, 'bonus') > 0) {
      return fail('Delete the bonus items first. Only Total of marks allows them.', {
        aggregation: 'Delete the bonus items first.',
      });
    }
  }
  await runBatch(db, [
    db
      .update(components)
      .set({
        name: input.name,
        weight: input.weight,
        aggregation: input.aggregation,
        bestN: input.bestN,
        capAtWeight: input.capAtWeight,
        decimals: input.decimals,
      })
      .where(and(eq(components.courseId, input.courseId), eq(components.id, input.componentId))),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'component.update',
      summary: JSON.stringify({
        component: current.name,
        from: {
          name: current.name,
          weight: current.weight,
          aggregation: current.aggregation,
          bestN: current.bestN,
          capAtWeight: current.capAtWeight,
          decimals: current.decimals,
        },
        to: {
          name: input.name,
          weight: input.weight,
          aggregation: input.aggregation,
          bestN: input.bestN,
          capAtWeight: input.capAtWeight,
          decimals: input.decimals,
        },
      }),
    }),
  ]);
  return ok();
});

export const moveComponent = courseAction('manage', moveComponentSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, { componentIds: [input.componentId] }))) return fail(NOT_FOUND);
  const db = getDb();
  const list = await db
    .select({ id: components.id, position: components.position, name: components.name })
    .from(components)
    .where(eq(components.courseId, input.courseId))
    .orderBy(components.position, components.createdAt, components.id);
  const moves = reorder(list, input.componentId, input.direction);
  if (!moves) return ok();
  const changed = moves.filter((move) => list.find((entry) => entry.id === move.id)?.position !== move.position);
  const name = list.find((entry) => entry.id === input.componentId)?.name ?? '';
  await runBatch(db, [
    ...changed.map((move) =>
      db
        .update(components)
        .set({ position: move.position })
        .where(and(eq(components.courseId, input.courseId), eq(components.id, move.id))),
    ),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'component.move',
      summary: JSON.stringify({ component: name, direction: input.direction }),
    }),
  ]);
  return ok();
});

export const deleteComponent = courseAction('manage', deleteComponentSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, { componentIds: [input.componentId] }))) return fail(NOT_FOUND);
  const db = getDb();
  const current = await loadComponent(db, input.courseId, input.componentId);
  if (!current) return fail(NOT_FOUND);
  const own = await itemsOfComponent(db, input.courseId, input.componentId);
  const itemIds = own.map((item) => item.id);
  const [markRow] =
    itemIds.length === 0
      ? [{ total: 0 }]
      : await db.select({ total: count() }).from(marks).where(inArray(marks.itemId, itemIds));
  const [bonusRow] = await db
    .select({ total: count() })
    .from(adjustments)
    .where(and(eq(adjustments.courseId, input.courseId), eq(adjustments.componentId, input.componentId)));
  await runBatch(db, [
    ...deleteComponentStmts(db, input.courseId, input.componentId),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'component.delete',
      summary: JSON.stringify({
        component: current.name,
        items: own.length,
        marksRemoved: markRow?.total ?? 0,
        bonusEntriesMovedToTotal: bonusRow?.total ?? 0,
      }),
    }),
  ]);
  return ok();
});

export const createItem = courseAction('manage', createItemSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, { componentIds: [input.componentId] }))) return fail(NOT_FOUND);
  const db = getDb();
  const component = await loadComponent(db, input.courseId, input.componentId);
  if (!component) return fail(NOT_FOUND);
  const own = await itemsOfComponent(db, input.courseId, input.componentId);
  if (input.kind === 'bonus') {
    if (component.aggregation !== 'sum') return fail(BONUS_NEEDS_SUM, { kind: BONUS_NEEDS_SUM });
    if (countKind(own, 'regular') === 0) return fail(BONUS_NEEDS_REGULAR, { kind: BONUS_NEEDS_REGULAR });
  }
  const id = newId();
  const position = own.reduce((top, item) => Math.max(top, item.position), -1) + 1;
  await runBatch(db, [
    db.insert(items).values({
      id,
      courseId: input.courseId,
      componentId: input.componentId,
      name: input.name,
      maxMarks: input.maxMarks,
      kind: input.kind,
      coTag: input.coTag,
      date: input.date,
      published: false,
      position,
    }),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'item.create',
      summary: JSON.stringify({ component: component.name, item: input.name, max: input.maxMarks, kind: input.kind }),
    }),
  ]);
  return ok({ itemId: id });
});

export const updateItem = courseAction('manage', updateItemSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, { itemIds: [input.itemId] }))) return fail(NOT_FOUND);
  const db = getDb();
  const current = await loadItem(db, input.courseId, input.itemId);
  if (!current) return fail(NOT_FOUND);
  const component = await loadComponent(db, input.courseId, current.componentId);
  if (!component) return fail(NOT_FOUND);
  const own = await itemsOfComponent(db, input.courseId, current.componentId);

  if (input.kind === 'bonus') {
    if (component.aggregation !== 'sum') return fail(BONUS_NEEDS_SUM, { kind: BONUS_NEEDS_SUM });
    if (countKind(own, 'regular', current.id) === 0) return fail(BONUS_NEEDS_REGULAR, { kind: BONUS_NEEDS_REGULAR });
  }
  if (input.maxMarks < current.maxMarks) {
    const [over] = await db
      .select({ total: count() })
      .from(marks)
      .where(and(eq(marks.itemId, current.id), gt(marks.score, input.maxMarks)));
    if ((over?.total ?? 0) > 0) {
      const message = `${over?.total} marks are above ${input.maxMarks}. Fix them in the marks grid first.`;
      return fail(message, { maxMarks: message });
    }
  }
  await runBatch(db, [
    db
      .update(items)
      .set({ name: input.name, maxMarks: input.maxMarks, kind: input.kind, coTag: input.coTag, date: input.date })
      .where(and(eq(items.courseId, input.courseId), eq(items.id, input.itemId))),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'item.update',
      summary: JSON.stringify({
        component: component.name,
        item: current.name,
        from: {
          name: current.name,
          max: current.maxMarks,
          kind: current.kind,
          coTag: current.coTag,
          date: current.date,
        },
        to: { name: input.name, max: input.maxMarks, kind: input.kind, coTag: input.coTag, date: input.date },
      }),
    }),
  ]);
  return ok();
});

export const moveItem = courseAction('manage', moveItemSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, { itemIds: [input.itemId] }))) return fail(NOT_FOUND);
  const db = getDb();
  const current = await loadItem(db, input.courseId, input.itemId);
  if (!current) return fail(NOT_FOUND);
  const own = await itemsOfComponent(db, input.courseId, current.componentId);
  const moves = reorder(own, input.itemId, input.direction);
  if (!moves) return ok();
  const changed = moves.filter((move) => own.find((entry) => entry.id === move.id)?.position !== move.position);
  await runBatch(db, [
    ...changed.map((move) =>
      db
        .update(items)
        .set({ position: move.position })
        .where(and(eq(items.courseId, input.courseId), eq(items.id, move.id))),
    ),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'item.move',
      summary: JSON.stringify({ item: current.name, direction: input.direction }),
    }),
  ]);
  return ok();
});

export const deleteItem = courseAction('manage', deleteItemSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, { itemIds: [input.itemId] }))) return fail(NOT_FOUND);
  const db = getDb();
  const current = await loadItem(db, input.courseId, input.itemId);
  if (!current) return fail(NOT_FOUND);
  if (current.kind === 'regular') {
    const own = await itemsOfComponent(db, input.courseId, current.componentId);
    if (countKind(own, 'regular', current.id) === 0 && countKind(own, 'bonus') > 0) {
      return fail('Delete the bonus items first. A bonus item needs a regular item.');
    }
  }
  const [markRow] = await db.select({ total: count() }).from(marks).where(eq(marks.itemId, current.id));
  await runBatch(db, [
    ...deleteItemStmts(db, input.courseId, input.itemId),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: 'item.delete',
      summary: JSON.stringify({ item: current.name, marksRemoved: markRow?.total ?? 0 }),
    }),
  ]);
  return ok();
});

export const setItemPublished = courseAction('manage', setItemPublishedSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, { itemIds: [input.itemId] }))) return fail(NOT_FOUND);
  const db = getDb();
  const current = await loadItem(db, input.courseId, input.itemId);
  if (!current) return fail(NOT_FOUND);
  await runBatch(db, [
    db
      .update(items)
      .set({ published: input.published })
      .where(and(eq(items.courseId, input.courseId), eq(items.id, input.itemId))),
    auditStmt(db, {
      courseId: input.courseId,
      actorType: 'staff',
      actorId: staff.id,
      action: input.published ? 'item.publish' : 'item.unpublish',
      summary: JSON.stringify({ item: current.name }),
    }),
  ]);
  return ok({ published: input.published });
});

export const setComponentPublished = courseAction('manage', setComponentPublishedSchema, async ({ input, staff }) => {
  if (!(await assertCourseRefs(input.courseId, { componentIds: [input.componentId] }))) return fail(NOT_FOUND);
  const db = getDb();
  const component = await loadComponent(db, input.courseId, input.componentId);
  if (!component) return fail(NOT_FOUND);
  const own = await itemsOfComponent(db, input.courseId, input.componentId);
  const changing = own.filter((item) => item.published !== input.published);
  const stmts: Stmt[] = [];
  if (changing.length > 0) {
    stmts.push(
      db
        .update(items)
        .set({ published: input.published })
        .where(and(eq(items.courseId, input.courseId), eq(items.componentId, input.componentId))),
      auditStmt(db, {
        courseId: input.courseId,
        actorType: 'staff',
        actorId: staff.id,
        action: input.published ? 'component.publish' : 'component.unpublish',
        summary: JSON.stringify({ component: component.name, items: changing.map((item) => item.name) }),
      }),
    );
  }
  await runBatch(db, stmts);
  return ok({ changed: changing.length });
});
