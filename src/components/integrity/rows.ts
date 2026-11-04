import type { CaseStatus } from '@/lib/validation/integrity';

export type CaseRow = {
  id: string;
  enrollmentId: string;
  studentCode: string;
  name: string;
  withdrawn: boolean;
  itemId: string | null;
  itemName: string | null;
  title: string;
  similarity: number | null;
  aiPercent: number | null;
  link: string | null;
  status: CaseStatus;
  penaltyPoints: number | null;
  penaltyComponentId: string | null;
  /** 'Course total' or the component name, only for a penalty. */
  penaltyTargetLabel: string | null;
  /** From the linked adjustment; true when the case has none. */
  showToStudent: boolean;
  note: string | null;
  createdAt: number;
};

export type CaseRowsInput = {
  students: ReadonlyArray<{ enrollmentId: string; studentCode: string; name: string; status: 'active' | 'withdrawn' }>;
  items: ReadonlyArray<{ id: string; name: string }>;
  components: ReadonlyArray<{ id: string; name: string }>;
  cases: ReadonlyArray<{
    id: string;
    enrollmentId: string;
    itemId: string | null;
    title: string;
    similarity: number | null;
    aiPercent: number | null;
    link: string | null;
    status: CaseStatus;
    penaltyPoints: number | null;
    penaltyComponentId: string | null;
    note: string | null;
    createdAt: number;
  }>;
  adjustments: ReadonlyArray<{ integrityCaseId: string | null; visibleToStudent: boolean }>;
};

/** Newest first. */
export function buildCaseRows(input: CaseRowsInput): CaseRow[] {
  const people = new Map(input.students.map((student) => [student.enrollmentId, student]));
  const itemNames = new Map(input.items.map((item) => [item.id, item.name]));
  const componentNames = new Map(input.components.map((component) => [component.id, component.name]));
  const visibleByCase = new Map<string, boolean>();
  for (const adjustment of input.adjustments) {
    if (adjustment.integrityCaseId !== null) visibleByCase.set(adjustment.integrityCaseId, adjustment.visibleToStudent);
  }

  const rows: CaseRow[] = [];
  for (const entry of input.cases) {
    const student = people.get(entry.enrollmentId);
    if (!student) continue;
    const hasPenalty = entry.status === 'penalized' && entry.penaltyPoints !== null && entry.penaltyPoints > 0;
    rows.push({
      id: entry.id,
      enrollmentId: entry.enrollmentId,
      studentCode: student.studentCode,
      name: student.name,
      withdrawn: student.status === 'withdrawn',
      itemId: entry.itemId,
      itemName: entry.itemId === null ? null : (itemNames.get(entry.itemId) ?? null),
      title: entry.title,
      similarity: entry.similarity,
      aiPercent: entry.aiPercent,
      link: entry.link,
      status: entry.status,
      penaltyPoints: entry.penaltyPoints,
      penaltyComponentId: entry.penaltyComponentId,
      penaltyTargetLabel: !hasPenalty
        ? null
        : entry.penaltyComponentId === null
          ? 'Course total'
          : (componentNames.get(entry.penaltyComponentId) ?? 'Course total'),
      showToStudent: visibleByCase.get(entry.id) ?? true,
      note: entry.note,
      createdAt: entry.createdAt,
    });
  }
  return rows.sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
}
