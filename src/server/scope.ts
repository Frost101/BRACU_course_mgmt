import 'server-only';
import { and, eq, inArray } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { getDb } from '@/lib/db';
import { adjustments, classSessions, components, enrollments, integrityCases, items } from '@/lib/db/schema';

export type CourseRefs = {
  enrollmentIds?: readonly string[];
  itemIds?: readonly string[];
  sessionIds?: readonly string[];
  componentIds?: readonly string[];
  adjustmentIds?: readonly string[];
  caseIds?: readonly string[];
};

const IN_LIST_LIMIT = 500;

type Lookup = { stmt: BatchItem<'sqlite'>; expected: number };

function uniqueChunks(ids: readonly string[] | undefined): string[][] {
  const unique = [...new Set(ids ?? [])];
  const chunks: string[][] = [];
  for (let start = 0; start < unique.length; start += IN_LIST_LIMIT) {
    chunks.push(unique.slice(start, start + IN_LIST_LIMIT));
  }
  return chunks;
}

function buildLookups(courseId: string, refs: CourseRefs): Lookup[] {
  const db = getDb();
  const lookups: Lookup[] = [];
  const add = (ids: readonly string[] | undefined, make: (part: string[]) => BatchItem<'sqlite'>) => {
    for (const part of uniqueChunks(ids)) lookups.push({ stmt: make(part), expected: part.length });
  };
  add(refs.enrollmentIds, (part) =>
    db.select({ id: enrollments.id }).from(enrollments).where(and(eq(enrollments.courseId, courseId), inArray(enrollments.id, part))),
  );
  add(refs.itemIds, (part) =>
    db.select({ id: items.id }).from(items).where(and(eq(items.courseId, courseId), inArray(items.id, part))),
  );
  add(refs.sessionIds, (part) =>
    db
      .select({ id: classSessions.id })
      .from(classSessions)
      .where(and(eq(classSessions.courseId, courseId), inArray(classSessions.id, part))),
  );
  add(refs.componentIds, (part) =>
    db
      .select({ id: components.id })
      .from(components)
      .where(and(eq(components.courseId, courseId), inArray(components.id, part))),
  );
  add(refs.adjustmentIds, (part) =>
    db
      .select({ id: adjustments.id })
      .from(adjustments)
      .where(and(eq(adjustments.courseId, courseId), inArray(adjustments.id, part))),
  );
  add(refs.caseIds, (part) =>
    db
      .select({ id: integrityCases.id })
      .from(integrityCases)
      .where(and(eq(integrityCases.courseId, courseId), inArray(integrityCases.id, part))),
  );
  return lookups;
}

/**
 * True only when every provided id exists and belongs to the course. Ids are deduplicated and all
 * lookups share one database round trip.
 */
export async function assertCourseRefs(courseId: string, refs: CourseRefs): Promise<boolean> {
  const lookups = buildLookups(courseId, refs);
  if (lookups.length === 0) return true;
  const results: unknown[] = await getDb().batch(lookups.map((l) => l.stmt) as unknown as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]);
  return lookups.every((lookup, index) => {
    const rows = results[index];
    return Array.isArray(rows) && rows.length === lookup.expected;
  });
}
