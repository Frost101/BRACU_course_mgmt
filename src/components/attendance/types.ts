// Plain props shared by the attendance client components.

export type SessionRow = {
  id: string;
  date: string;
  label: string;
  topic: string | null;
  counts: boolean;
  position: number;
  /** Active students marked present (credit above zero), and active students with any record. */
  present: number;
  marked: number;
  /** Every record of the session, including withdrawn students. */
  recordCount: number;
  held: boolean;
};

export type StatusOption = { key: string; code: string; label: string; color: string };

export type RosterStudent = { enrollmentId: string; code: string; name: string };
