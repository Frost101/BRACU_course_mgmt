// Client-safe: Zod schemas for the marks actions.
import { z } from 'zod';
import { idSchema } from './assessments';

export const MAX_MARK_CHANGES = 5000;

export const markChangeSchema = z.object({
  itemId: idSchema,
  enrollmentId: idSchema,
  score: z.number().finite().nullable(),
});

export const saveMarksBatchSchema = z.object({
  courseId: idSchema,
  changes: z.array(markChangeSchema).max(MAX_MARK_CHANGES, `Save at most ${MAX_MARK_CHANGES} cells at once.`),
});

export const setItemPublishedFromGridSchema = z.object({
  courseId: idSchema,
  itemId: idSchema,
  published: z.boolean(),
});

export const fillBonusFromAttendanceSchema = z.object({
  courseId: idSchema,
  itemId: idSchema,
  /** One value per attendance band, in the order of the course settings. */
  values: z.array(z.number().finite().min(0)).min(1).max(20),
});

export type MarkChange = z.input<typeof markChangeSchema>;
export type SaveMarksBatchInput = z.input<typeof saveMarksBatchSchema>;
export type FillBonusInput = z.input<typeof fillBonusFromAttendanceSchema>;

export type MarkCellFailure = { itemId: string; enrollmentId: string; error: string };
export type SaveMarksResult = { saved: number; failed: MarkCellFailure[] };
export type FillBonusResult = { cells: Array<{ enrollmentId: string; score: number }> };
