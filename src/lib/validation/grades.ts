import { z } from 'zod';

// Client-safe: the same schema validates the form control and the action input.

const idText = z.string().min(1).max(64);

export const setSpecialGradeSchema = z.object({
  courseId: idText,
  enrollmentId: idText,
  /** null clears the special grade. */
  grade: z.enum(['I', 'P']).nullable(),
});

export type SetSpecialGradeInput = z.infer<typeof setSpecialGradeSchema>;
