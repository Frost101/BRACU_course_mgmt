/** Plain data the portal page hands to the client cards. */
export type PortalStudent = {
  enrollmentId: string;
  code: string;
  name: string;
  hasEmail: boolean;
  hasPassword: boolean;
};

export type EmailItemOption = {
  id: string;
  name: string;
  componentId: string;
  componentName: string;
  kind: 'regular' | 'bonus';
  published: boolean;
  /** Enrollment ids of active students with a mark for this item. */
  markedIds: string[];
};

/** A component that has items, in course order. */
export type EmailComponentOption = { id: string; name: string };

export type WarningStudent = {
  enrollmentId: string;
  code: string;
  name: string;
  hasEmail: boolean;
  percent: number | null;
  canStillMiss: number | null;
};

/** Shared by every send card. */
export type SendContext = {
  courseId: string;
  /** Email is set up and links work, and the course is not archived. */
  canSend: boolean;
  /** Emails left today. */
  remaining: number;
};
