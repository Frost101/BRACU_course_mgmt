import { z } from 'zod';

// Client-safe: the same schemas validate inputs in the actions and shape the results in the browser.

/** Recipients per action call. Each call sends at most this many emails. */
export const EMAIL_BATCH_SIZE = 8;
export const MAX_ANNOUNCEMENT_LENGTH = 2000;

const idText = z.string().min(1).max(64);
const courseId = idText;
const recipients = z.array(idText).min(1).max(EMAIL_BATCH_SIZE);

export const savePortalSettingsSchema = z.object({
  courseId,
  visible: z.boolean(),
  showAttendance: z.boolean(),
  showClassAverage: z.boolean(),
  showRunningTotal: z.boolean(),
  showGrade: z.boolean(),
  showPredictor: z.boolean(),
  showAdjustments: z.boolean(),
  announcement: z.string().max(MAX_ANNOUNCEMENT_LENGTH, `Use ${MAX_ANNOUNCEMENT_LENGTH} characters or fewer.`),
});

export const makeAdjustmentsVisibleSchema = z.object({
  courseId,
  adjustmentIds: z.array(idText).min(1).max(500),
});

export const publishItemForEmailSchema = z.object({ courseId, itemId: idText });
/** Publishes several items at once, for emailing a whole component. */
export const publishItemsForEmailSchema = z.object({ courseId, itemIds: z.array(idText).min(1).max(200) });

export const sendInvitesBatchSchema = z.object({
  courseId,
  enrollmentIds: recipients,
  /** Skip students who already have a password. Retries of failed sends turn this off. */
  onlyWithoutPassword: z.boolean(),
});

export const sendMarksBatchSchema = z.object({ courseId, itemId: idText, enrollmentIds: recipients });
/** Every published item of one component, with the total and the weighted score. */
export const sendComponentMarksBatchSchema = z.object({ courseId, componentId: idText, enrollmentIds: recipients });
export const sendReportBatchSchema = z.object({ courseId, enrollmentIds: recipients });
export const sendAttendanceWarningBatchSchema = z.object({ courseId, enrollmentIds: recipients });

/** One recipient in the answer of a batch action. `skipped` means no email was attempted. */
export type SendRow = {
  enrollmentId: string;
  name: string;
  ok: boolean;
  error?: string;
  retryable?: boolean;
  skipped?: boolean;
};

export type SendBatchData = { results: SendRow[] };
