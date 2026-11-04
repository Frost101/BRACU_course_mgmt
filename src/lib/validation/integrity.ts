// Client-safe: Zod schemas and shared rules for the integrity actions.
import { z } from 'zod';

export const MAX_PASTE_CASES = 500;
export const FLAG_THRESHOLD = 20;
export const PENALTY_LIMIT = 1000;
export const AI_HIDDEN_NOTE = 'AI under 20% (*%)';

export type CaseStatus = 'open' | 'penalized' | 'cleared';

const idSchema = z.string().min(1).max(64);

/** Links are stored and shown only when they are http or https. */
export function isHttpUrl(text: string): boolean {
  try {
    const url = new URL(text);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname !== '';
  } catch {
    return false;
  }
}

/** Status for a pasted row: a non-zero penalty wins, otherwise 20% or more on either score opens the case. */
export function statusForPaste(row: { similarity: number | null; aiPercent: number | null; penalty: number | null }): CaseStatus {
  if (row.penalty !== null && row.penalty !== 0) return 'penalized';
  const flagged = (row.similarity ?? 0) >= FLAG_THRESHOLD || (row.aiPercent ?? 0) >= FLAG_THRESHOLD;
  return flagged ? 'open' : 'cleared';
}

function atMostTwoDecimals(value: number): boolean {
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}

const percentSchema = z
  .number({ error: 'Enter a number from 0 to 100.' })
  .finite('Enter a number from 0 to 100.')
  .min(0, 'Enter a number from 0 to 100.')
  .max(100, 'Enter a number from 0 to 100.')
  .refine(atMostTwoDecimals, 'Use at most 2 decimals.')
  .nullable();

const penaltySchema = z
  .number({ error: 'Enter a number.' })
  .finite('Enter a number.')
  .min(0, 'Enter a positive number.')
  .max(PENALTY_LIMIT, `Use ${PENALTY_LIMIT} points or fewer.`)
  .refine(atMostTwoDecimals, 'Use at most 2 decimals.')
  .nullable();

const titleSchema = z.string({ error: 'Enter a title.' }).trim().max(200, 'Use 200 characters or fewer.');

const linkSchema = z
  .string()
  .trim()
  .max(2000, 'That link is too long.')
  .transform((value) => (value === '' ? null : value))
  .refine((value) => value === null || isHttpUrl(value), 'Use a link that starts with http:// or https://.');

const noteSchema = z
  .string()
  .trim()
  .max(1000, 'Use 1000 characters or fewer.')
  .transform((value) => (value === '' ? null : value));

const caseFields = {
  itemId: idSchema.nullable(),
  title: titleSchema,
  similarity: percentSchema,
  aiPercent: percentSchema,
  link: linkSchema,
  status: z.enum(['open', 'penalized', 'cleared']),
  penaltyPoints: penaltySchema,
  penaltyComponentId: idSchema.nullable(),
  showToStudent: z.boolean(),
  note: noteSchema,
};

type CaseFields = {
  itemId: string | null;
  title: string;
  status: CaseStatus;
  penaltyPoints: number | null;
  penaltyComponentId: string | null;
};

/** Needs an item or a title. Only a penalized case keeps penalty fields, and zero points means none. */
function normalizeCase<T extends CaseFields>(value: T, ctx: z.RefinementCtx): T {
  if (value.itemId === null && value.title === '') {
    ctx.addIssue({ code: 'custom', path: ['title'], message: 'Enter a title or choose an item.' });
  }
  if (value.status !== 'penalized') return { ...value, penaltyPoints: null, penaltyComponentId: null };
  const points = value.penaltyPoints !== null && value.penaltyPoints > 0 ? value.penaltyPoints : null;
  return { ...value, penaltyPoints: points, penaltyComponentId: points === null ? null : value.penaltyComponentId };
}

export const createCaseSchema = z
  .object({ courseId: idSchema, enrollmentId: idSchema, ...caseFields })
  .transform((value, ctx) => normalizeCase(value, ctx));

export const updateCaseSchema = z
  .object({ courseId: idSchema, caseId: idSchema, ...caseFields })
  .transform((value, ctx) => normalizeCase(value, ctx));

export const deleteCaseSchema = z.object({ courseId: idSchema, caseId: idSchema });

export const pasteCasesSchema = z
  .object({
    courseId: idSchema,
    itemId: idSchema.nullable(),
    title: titleSchema,
    penaltyComponentId: idSchema.nullable(),
    showToStudent: z.boolean(),
    rows: z
      .array(
        z.object({
          enrollmentId: idSchema,
          similarity: percentSchema,
          aiPercent: percentSchema,
          aiHidden: z.boolean(),
          link: z.string().max(2000).nullable(),
          penalty: penaltySchema,
        }),
      )
      .min(1, 'Paste at least one row.')
      .max(MAX_PASTE_CASES, `Paste at most ${MAX_PASTE_CASES} rows at a time.`),
  })
  .superRefine((value, ctx) => {
    if (value.itemId === null && value.title === '') {
      ctx.addIssue({ code: 'custom', path: ['title'], message: 'Enter a title or choose an item.' });
    }
  });

export type CreateCaseInput = z.input<typeof createCaseSchema>;
export type UpdateCaseInput = z.input<typeof updateCaseSchema>;
export type PasteCasesInput = z.input<typeof pasteCasesSchema>;
