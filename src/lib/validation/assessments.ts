// Client-safe: Zod schemas for the assessments actions.
import { z } from 'zod';
import { isISODate } from '@/lib/dates';

export const idSchema = z.string().min(1).max(64);

export const MAX_MARKS_LIMIT = 1000;
export const BEST_N_LIMIT = 50;

function atMostTwoDecimals(value: number): boolean {
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}

const nameSchema = z
  .string({ error: 'Enter a name.' })
  .trim()
  .min(1, 'Enter a name.')
  .max(80, 'Use 80 characters or fewer.');

const weightSchema = z
  .number({ error: 'Enter a number.' })
  .min(0, 'Weight must be 0 to 100.')
  .max(100, 'Weight must be 0 to 100.')
  .refine(atMostTwoDecimals, 'Use at most 2 decimals.');

const maxMarksSchema = z
  .number({ error: 'Enter a number.' })
  .gt(0, 'Maximum must be more than 0.')
  .max(MAX_MARKS_LIMIT, `Maximum must be ${MAX_MARKS_LIMIT} or less.`)
  .refine(atMostTwoDecimals, 'Use at most 2 decimals.');

const aggregationSchema = z.enum(['sum', 'average', 'best_n']);

const decimalsSchema = z.number().int().min(0).max(2).nullable();

const componentFields = {
  name: nameSchema,
  weight: weightSchema,
  aggregation: aggregationSchema,
  bestN: z.number().int().nullable(),
  capAtWeight: z.boolean(),
  decimals: decimalsSchema,
};

type ComponentFields = {
  aggregation: z.infer<typeof aggregationSchema>;
  bestN: number | null;
};

/** best_n needs N from 1 to 50. Other rules ignore N and store null. */
function normalizeBestN<T extends ComponentFields>(value: T, ctx: z.RefinementCtx): T {
  if (value.aggregation !== 'best_n') return { ...value, bestN: null };
  if (value.bestN === null || value.bestN < 1 || value.bestN > BEST_N_LIMIT) {
    ctx.addIssue({ code: 'custom', path: ['bestN'], message: `Enter a whole number from 1 to ${BEST_N_LIMIT}.` });
  }
  return value;
}

export const createComponentSchema = z
  .object({ courseId: idSchema, ...componentFields })
  .transform((value, ctx) => normalizeBestN(value, ctx));

export const updateComponentSchema = z
  .object({ courseId: idSchema, componentId: idSchema, ...componentFields })
  .transform((value, ctx) => normalizeBestN(value, ctx));

const directionSchema = z.enum(['up', 'down']);

export const moveComponentSchema = z.object({ courseId: idSchema, componentId: idSchema, direction: directionSchema });
export const deleteComponentSchema = z.object({ courseId: idSchema, componentId: idSchema });

const coTagSchema = z
  .string()
  .trim()
  .max(20, 'Use 20 characters or fewer.')
  .nullable()
  .transform((value) => (value === null || value === '' ? null : value));

const dateSchema = z
  .string()
  .trim()
  .nullable()
  .transform((value) => (value === null || value === '' ? null : value))
  .refine((value) => value === null || isISODate(value), 'Enter a valid date.');

const itemFields = {
  name: nameSchema,
  maxMarks: maxMarksSchema,
  kind: z.enum(['regular', 'bonus']),
  coTag: coTagSchema,
  date: dateSchema,
};

export const createItemSchema = z.object({ courseId: idSchema, componentId: idSchema, ...itemFields });
export const updateItemSchema = z.object({ courseId: idSchema, itemId: idSchema, ...itemFields });
export const moveItemSchema = z.object({ courseId: idSchema, itemId: idSchema, direction: directionSchema });
export const deleteItemSchema = z.object({ courseId: idSchema, itemId: idSchema });
export const setItemPublishedSchema = z.object({ courseId: idSchema, itemId: idSchema, published: z.boolean() });
export const setComponentPublishedSchema = z.object({
  courseId: idSchema,
  componentId: idSchema,
  published: z.boolean(),
});

export type CreateComponentInput = z.input<typeof createComponentSchema>;
export type UpdateComponentInput = z.input<typeof updateComponentSchema>;
export type CreateItemInput = z.input<typeof createItemSchema>;
export type UpdateItemInput = z.input<typeof updateItemSchema>;
