import { formatDateShort } from '@/lib/dates';
import { fmtSigned } from '@/lib/format';
import { compareStudentCodes } from '@/lib/students';
import { clean, computeComponentScore, roundHalfUp, summarizeBonus } from '@/lib/grading';
import type { GAdjustment, GComponent, GItem, GMark, MarkMap } from '@/lib/grading';

export type AdjustmentRow = {
  id: string;
  enrollmentId: string;
  studentCode: string;
  name: string;
  withdrawn: boolean;
  componentId: string | null;
  /** 'Course total' or the component name. */
  targetLabel: string;
  points: number;
  /** The change the entry makes to the component score (weighted, after the cap and decimals), only when it differs from points. */
  applied: number | null;
  reason: string;
  visible: boolean;
  /** Set for rows made by an integrity case. */
  caseId: string | null;
  createdAt: number;
  /** YYYY-MM-DD. */
  date: string;
  dateLabel: string;
};

export type AdjustmentRowsInput = {
  students: ReadonlyArray<{ enrollmentId: string; studentCode: string; name: string; status: 'active' | 'withdrawn' }>;
  components: ReadonlyArray<GComponent>;
  items: ReadonlyArray<GItem>;
  marks: ReadonlyArray<GMark>;
  adjustments: ReadonlyArray<GAdjustment & { reason: string; integrityCaseId: string | null; createdAt: number; date: string }>;
};

export const TOTAL_LABEL = 'Course total';

const EPSILON = 0.005;

/** Newest date first, ties by creation time. Component-targeted rows get the effect of the entry after the component's cap and decimals. */
export function buildAdjustmentRows(input: AdjustmentRowsInput): AdjustmentRow[] {
  const people = new Map(input.students.map((student) => [student.enrollmentId, student]));
  const componentById = new Map(input.components.map((component) => [component.id, component]));
  const items = [...input.items];

  const marksByEnrollment = new Map<string, MarkMap>();
  for (const mark of input.marks) {
    const map = marksByEnrollment.get(mark.enrollmentId) ?? {};
    map[mark.itemId] = mark.score;
    marksByEnrollment.set(mark.enrollmentId, map);
  }
  const adjustmentsByEnrollment = new Map<string, GAdjustment[]>();
  for (const adjustment of input.adjustments) {
    const list = adjustmentsByEnrollment.get(adjustment.enrollmentId) ?? [];
    list.push(adjustment);
    adjustmentsByEnrollment.set(adjustment.enrollmentId, list);
  }

  function appliedChange(adjustment: GAdjustment): number | null {
    if (adjustment.componentId === null) return null;
    const component = componentById.get(adjustment.componentId);
    if (!component) return null;
    const all = adjustmentsByEnrollment.get(adjustment.enrollmentId) ?? [];
    const marks = marksByEnrollment.get(adjustment.enrollmentId) ?? {};
    const score = (list: GAdjustment[]) => computeComponentScore({ component, items, marks, adjustments: list, audience: 'staff' }).score;
    const withEntry = score(all);
    const without = score(all.filter((entry) => entry.id !== adjustment.id));
    const change = roundHalfUp(clean(withEntry - without), 2);
    return Math.abs(change - adjustment.points) > EPSILON ? change : null;
  }

  const rows: AdjustmentRow[] = [];
  for (const adjustment of input.adjustments) {
    const student = people.get(adjustment.enrollmentId);
    if (!student) continue;
    const component = adjustment.componentId === null ? null : (componentById.get(adjustment.componentId) ?? null);
    rows.push({
      id: adjustment.id,
      enrollmentId: adjustment.enrollmentId,
      studentCode: student.studentCode,
      name: student.name,
      withdrawn: student.status === 'withdrawn',
      componentId: adjustment.componentId,
      targetLabel: component ? component.name : TOTAL_LABEL,
      points: adjustment.points,
      applied: appliedChange(adjustment),
      reason: adjustment.reason,
      visible: adjustment.visibleToStudent,
      caseId: adjustment.integrityCaseId,
      createdAt: adjustment.createdAt,
      date: adjustment.date,
      dateLabel: formatDateShort(adjustment.date),
    });
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt || a.id.localeCompare(b.id));
}

export type StudentBonusRow = {
  enrollmentId: string;
  studentCode: string;
  name: string;
  withdrawn: boolean;
  entries: number;
  points: number;
  /** What all entries add to the course total, after weighting, caps and decimals. */
  effect: number;
  /** 'Quiz +2 (+0.5)', 'Course total +1'. */
  breakdown: string[];
};

/** One row per student with at least one entry, in ID order. Hidden entries count too. */
export function buildStudentBonusRows(input: AdjustmentRowsInput): StudentBonusRow[] {
  const componentNames = new Map(input.components.map((component) => [component.id, component.name]));
  const byEnrollment = new Map<string, GAdjustment[]>();
  for (const adjustment of input.adjustments) {
    const list = byEnrollment.get(adjustment.enrollmentId) ?? [];
    list.push(adjustment);
    byEnrollment.set(adjustment.enrollmentId, list);
  }
  const rows: StudentBonusRow[] = [];
  for (const student of input.students) {
    const adjustments = byEnrollment.get(student.enrollmentId);
    if (!adjustments) continue;
    const marks: MarkMap = {};
    for (const mark of input.marks) if (mark.enrollmentId === student.enrollmentId) marks[mark.itemId] = mark.score;
    const summary = summarizeBonus({ components: input.components, items: input.items, marks, adjustments, audience: 'staff' });
    rows.push({
      enrollmentId: student.enrollmentId,
      studentCode: student.studentCode,
      name: student.name,
      withdrawn: student.status === 'withdrawn',
      entries: adjustments.length,
      points: summary.points,
      effect: summary.effect,
      breakdown: summary.targets.map((t) => {
        const label = t.componentId === null ? TOTAL_LABEL : (componentNames.get(t.componentId) ?? TOTAL_LABEL);
        const points = fmtSigned(t.points);
        return Math.abs(t.points - t.effect) > EPSILON ? `${label} ${points} (${fmtSigned(t.effect)})` : `${label} ${points}`;
      }),
    });
  }
  return rows.sort((a, b) => compareStudentCodes(a.studentCode, b.studentCode));
}
