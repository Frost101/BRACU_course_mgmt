// Client-safe: Zod schemas for the adjustments actions.
import { z } from 'zod';

export const POINTS_LIMIT = 1000;
export const MAX_BATCH_STUDENTS = 500;
export const MAX_PASTE_ROWS = 500;
export const REASON_LIMIT = 300;

const idSchema = z.string().min(1).max(64);

function atMostTwoDecimals(value: number): boolean {
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}

export const pointsSchema = z
  .number({ error: 'Enter a number.' })
  .finite('Enter a number.')
  .refine((value) => value !== 0, 'Points cannot be 0.')
  .refine((value) => Math.abs(value) <= POINTS_LIMIT, `Use ${POINTS_LIMIT} points or fewer.`)
  .refine(atMostTwoDecimals, 'Use at most 2 decimals.');

const reasonSchema = z
  .string({ error: 'Enter a reason.' })
  .trim()
  .min(1, 'Enter a reason.')
  .max(REASON_LIMIT, `Use ${REASON_LIMIT} characters or fewer.`);

/** null means the course total. */
const targetSchema = idSchema.nullable();

export const createAdjustmentsSchema = z.object({
  courseId: idSchema,
  enrollmentIds: z
    .array(idSchema)
    .min(1, 'Choose at least one student.')
    .max(MAX_BATCH_STUDENTS, `Choose at most ${MAX_BATCH_STUDENTS} students at a time.`),
  componentId: targetSchema,
  points: pointsSchema,
  reason: reasonSchema,
  visibleToStudent: z.boolean(),
});

export const pasteAdjustmentsSchema = z
  .object({
    courseId: idSchema,
    componentId: targetSchema,
    defaultReason: z.string().trim().max(REASON_LIMIT, `Use ${REASON_LIMIT} characters or fewer.`),
    visibleToStudent: z.boolean(),
    rows: z
      .array(
        z.object({
          enrollmentId: idSchema,
          points: pointsSchema,
          reason: z.string().trim().max(REASON_LIMIT, `Use ${REASON_LIMIT} characters or fewer.`),
        }),
      )
      .min(1, 'Paste at least one row.')
      .max(MAX_PASTE_ROWS, `Paste at most ${MAX_PASTE_ROWS} rows at a time.`),
  })
  .superRefine((value, ctx) => {
    if (value.defaultReason === '' && value.rows.some((row) => row.reason === '')) {
      ctx.addIssue({ code: 'custom', path: ['defaultReason'], message: 'Enter a reason for rows that have none.' });
    }
  });

export const updateAdjustmentSchema = z.object({
  courseId: idSchema,
  adjustmentId: idSchema,
  componentId: targetSchema,
  points: pointsSchema,
  reason: reasonSchema,
  visibleToStudent: z.boolean(),
});

export const setAdjustmentVisibleSchema = z.object({
  courseId: idSchema,
  adjustmentId: idSchema,
  visible: z.boolean(),
});

export const deleteAdjustmentSchema = z.object({ courseId: idSchema, adjustmentId: idSchema });

export type CreateAdjustmentsInput = z.input<typeof createAdjustmentsSchema>;
export type PasteAdjustmentsInput = z.input<typeof pasteAdjustmentsSchema>;
export type UpdateAdjustmentInput = z.input<typeof updateAdjustmentSchema>;
