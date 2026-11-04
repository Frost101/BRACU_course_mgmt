// Client-safe: shared by the new course wizard and the createCourse action.
import { z } from 'zod';

export const SEASONS = ['Spring', 'Summer', 'Fall'] as const;
export type Season = (typeof SEASONS)[number];

export const SETUP_KINDS = ['bracu-theory', 'simple', 'blank', 'copy'] as const;
export type SetupKind = (typeof SETUP_KINDS)[number];

export const courseInfoSchema = z.object({
  code: z.string().trim().min(1, 'Enter the course code.').max(30, 'Use at most 30 characters.'),
  title: z.string().trim().min(1, 'Enter the course title.').max(200, 'Use at most 200 characters.'),
  section: z.string().trim().min(1, 'Enter the section.').max(30, 'Use at most 30 characters.'),
  season: z.enum(SEASONS, { error: 'Choose a semester.' }),
  year: z
    .string()
    .trim()
    .regex(/^\d{4}$/, 'Enter a 4-digit year.')
    .refine((value) => Number(value) >= 2000 && Number(value) <= 2100, 'Enter a year from 2000 to 2100.'),
  department: z.string().trim().min(1, 'Enter the department.').max(100, 'Use at most 100 characters.'),
  facultyName: z.string().trim().min(1, 'Enter the faculty name.').max(200, 'Use at most 200 characters.'),
});

export type CourseInfoInput = z.input<typeof courseInfoSchema>;

export const createCourseSchema = courseInfoSchema
  .extend({
    setup: z.enum(SETUP_KINDS),
    sourceCourseId: z.string().trim().max(64).default(''),
    includeSessions: z.boolean().default(false),
  })
  .superRefine((value, ctx) => {
    if (value.setup === 'copy' && value.sourceCourseId === '') {
      ctx.addIssue({ code: 'custom', path: ['sourceCourseId'], message: 'Choose a course to copy.' });
    }
  });

export type CreateCourseInput = z.input<typeof createCourseSchema>;
