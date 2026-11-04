import { and, eq, or, sql } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import type { Db } from './index';
import { attendance, marks } from './schema';

export type Stmt = BatchItem<'sqlite'>;

// SQLite allows 32766 bound variables per statement; 500 rows of 5 columns stays far below it.
const CHUNK_SIZE = 500;

function chunk<T>(rows: readonly T[]): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < rows.length; start += CHUNK_SIZE) {
    chunks.push(rows.slice(start, start + CHUNK_SIZE));
  }
  return chunks;
}

/** Runs statements as one atomic batch. Does nothing for an empty list. */
export async function runBatch(db: Db, stmts: readonly Stmt[]): Promise<void> {
  if (stmts.length === 0) return;
  await db.batch(stmts as unknown as [Stmt, ...Stmt[]]);
}

export type MarkUpsert = { itemId: string; enrollmentId: string; score: number; updatedBy: string | null };
export type AttendanceUpsert = { sessionId: string; enrollmentId: string; statusKey: string; updatedBy: string | null };
export type MarkCell = { itemId: string; enrollmentId: string };
export type AttendanceCell = { sessionId: string; enrollmentId: string };

export function upsertMarksStmts(db: Db, rows: readonly MarkUpsert[], now: Date): Stmt[] {
  return chunk(rows).map((part) =>
    db
      .insert(marks)
      .values(part.map((row) => ({ ...row, updatedAt: now })))
      .onConflictDoUpdate({
        target: [marks.itemId, marks.enrollmentId],
        set: {
          score: sql`excluded.score`,
          updatedAt: sql`excluded.updated_at`,
          updatedBy: sql`excluded.updated_by`,
        },
      }),
  );
}

export function upsertAttendanceStmts(db: Db, rows: readonly AttendanceUpsert[], now: Date): Stmt[] {
  return chunk(rows).map((part) =>
    db
      .insert(attendance)
      .values(part.map((row) => ({ ...row, updatedAt: now })))
      .onConflictDoUpdate({
        target: [attendance.sessionId, attendance.enrollmentId],
        set: {
          statusKey: sql`excluded.status_key`,
          updatedAt: sql`excluded.updated_at`,
          updatedBy: sql`excluded.updated_by`,
        },
      }),
  );
}

// Cells are (a, b) pairs, so each pair gets its own AND group. 400 pairs use 800 variables.
const DELETE_CHUNK_SIZE = 400;

function pairChunks<T>(cells: readonly T[]): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < cells.length; start += DELETE_CHUNK_SIZE) {
    chunks.push(cells.slice(start, start + DELETE_CHUNK_SIZE));
  }
  return chunks;
}

export function deleteMarksStmts(db: Db, cells: readonly MarkCell[]): Stmt[] {
  return pairChunks(cells).map((part) =>
    db.delete(marks).where(or(...part.map((c) => and(eq(marks.itemId, c.itemId), eq(marks.enrollmentId, c.enrollmentId))))),
  );
}

export function deleteAttendanceStmts(db: Db, cells: readonly AttendanceCell[]): Stmt[] {
  return pairChunks(cells).map((part) =>
    db
      .delete(attendance)
      .where(or(...part.map((c) => and(eq(attendance.sessionId, c.sessionId), eq(attendance.enrollmentId, c.enrollmentId))))),
  );
}

