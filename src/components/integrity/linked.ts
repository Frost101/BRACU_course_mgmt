import { clean } from '@/lib/grading';
import type { CaseStatus } from '@/lib/validation/integrity';

export type LinkedPlanInput = {
  status: CaseStatus;
  title: string;
  penaltyPoints: number | null;
  /** null means the course total. */
  penaltyComponentId: string | null;
  showToStudent: boolean;
};

export type LinkedAdjustmentPlan = {
  points: number;
  componentId: string | null;
  reason: string;
  visibleToStudent: boolean;
};

export function linkedReason(title: string): string {
  return `Academic integrity: ${title}`;
}

/**
 * The one adjustment a case needs, or null when it needs none. Only a penalized case with penalty
 * points above zero has one: points = -penalty, aimed at the penalty target.
 */
export function planLinkedAdjustment(input: LinkedPlanInput): LinkedAdjustmentPlan | null {
  if (input.status !== 'penalized') return null;
  const penalty = input.penaltyPoints;
  if (penalty === null || !Number.isFinite(penalty) || penalty <= 0) return null;
  return {
    points: -clean(penalty),
    componentId: input.penaltyComponentId,
    reason: linkedReason(input.title),
    visibleToStudent: input.showToStudent,
  };
}
