import { z } from 'zod';
import { isISODate } from '@/lib/dates';

export const MAX_BATCH_CHANGES = 2000;
export const MAX_SCHEDULE_CLASSES = 120;

const id = z.string().min(1).max(64);
const isoDate = z.string().refine(isISODate, 'Enter a valid date.');
const label = z.string().trim().min(1, 'Enter a label.').max(40, 'Use 40 characters or fewer.');
const topic = z
  .string()
  .trim()
  .max(200, 'Use 200 characters or fewer.')
  .nullish()
  .transform((value) => (value ? value : null));

export const createSessionSchema = z.object({ courseId: id, date: isoDate, label, topic });

export const updateSessionSchema = z.object({ courseId: id, sessionId: id, date: isoDate, label, topic });

export const deleteSessionSchema = z.object({ courseId: id, sessionId: id });

export const setSessionCountsSchema = z.object({ courseId: id, sessionId: id, counts: z.boolean() });

export const generateScheduleSchema = z.object({
  courseId: id,
  startDate: isoDate,
  weekdays: z.array(z.number().int().min(0).max(6)).min(1, 'Pick at least one weekday.').max(7),
  count: z.number().int().min(1, 'Enter at least 1 class.').max(MAX_SCHEDULE_CLASSES, `Enter ${MAX_SCHEDULE_CLASSES} classes or fewer.`),
});

export const saveAttendanceBatchSchema = z.object({
  courseId: id,
  changes: z
    .array(
      z.object({
        sessionId: id,
        enrollmentId: id,
        statusKey: z.string().min(1).max(32).nullable(),
      }),
    )
    .max(MAX_BATCH_CHANGES),
});

export type CreateSessionInput = z.input<typeof createSessionSchema>;
export type UpdateSessionInput = z.input<typeof updateSessionSchema>;
export type GenerateScheduleInput = z.input<typeof generateScheduleSchema>;
export type AttendanceChange = z.input<typeof saveAttendanceBatchSchema>['changes'][number];
