import { z } from 'zod';
import { isISODate } from '@/lib/dates';

export const MAX_BATCH_CHANGES = 2000;
export const MAX_SCHEDULE_CLASSES = 120;
export const MAX_IMPORT_COLUMNS = 150;
export const MAX_IMPORT_CELLS = 30000;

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

export const importAttendanceSchema = z
  .object({
    courseId: id,
    overwrite: z.boolean(),
    columns: z
      .array(
        z.object({
          // Null creates a class; an id adds the marks to that class (its date and label are not changed).
          sessionId: id.nullable(),
          date: isoDate,
          label,
          cells: z
            .array(z.object({ enrollmentId: id, statusKey: z.string().min(1).max(32) }))
            .max(MAX_IMPORT_CELLS, `Import ${MAX_IMPORT_CELLS} marks or fewer at a time.`),
        }),
      )
      .min(1, 'Choose at least one class to import.')
      .max(MAX_IMPORT_COLUMNS, `Import ${MAX_IMPORT_COLUMNS} classes or fewer at a time.`),
  })
  .superRefine((value, ctx) => {
    const total = value.columns.reduce((sum, column) => sum + column.cells.length, 0);
    if (total > MAX_IMPORT_CELLS) {
      ctx.addIssue({ code: 'custom', path: ['columns'], message: `Import ${MAX_IMPORT_CELLS} marks or fewer at a time.` });
    }
  });

export type CreateSessionInput = z.input<typeof createSessionSchema>;
export type UpdateSessionInput = z.input<typeof updateSessionSchema>;
export type GenerateScheduleInput = z.input<typeof generateScheduleSchema>;
export type AttendanceChange = z.input<typeof saveAttendanceBatchSchema>['changes'][number];
export type ImportAttendanceInput = z.input<typeof importAttendanceSchema>;
