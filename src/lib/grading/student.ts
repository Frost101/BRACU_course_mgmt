import { computeComponentScore, isAdjustmentVisible } from './component';
import { applyTotalRounding, clean, scaleRowFor, suffixFor } from './round';
import type {
  Audience,
  GAdjustment,
  GComponent,
  GEnrollment,
  GItem,
  GradingConfig,
  MarkMap,
  StudentResult,
} from './types';

export type StudentResultInput = {
  enrollment: GEnrollment;
  components: GComponent[];
  items: GItem[];
  /** itemId to score for this student. Marks of items that do not exist are ignored. */
  marks: MarkMap;
  adjustments: GAdjustment[];
  grading: GradingConfig;
  audience: Audience;
};

export function finalLetterOf(enrollment: GEnrollment, letter: string): string {
  if (enrollment.status === 'withdrawn') return 'W';
  return enrollment.specialGrade ?? letter;
}

export function computeStudentResult(input: StudentResultInput): StudentResult {
  const { enrollment, grading, audience, marks } = input;
  const adjustments = input.adjustments.filter((a) => a.enrollmentId === enrollment.id);
  const components = [...input.components].sort((a, b) => a.position - b.position);

  const componentResults = components.map((component) =>
    computeComponentScore({ component, items: input.items, marks, adjustments, audience }),
  );

  const totalAdjustment = clean(
    adjustments
      .filter((a) => a.componentId === null && isAdjustmentVisible(a, audience))
      .reduce((acc, a) => acc + a.points, 0),
  );

  const raw = componentResults.reduce((acc, c) => acc + c.score, 0) + totalAdjustment;
  const capped = grading.capTotal ? Math.min(Math.max(raw, 0), 100) : raw;
  const total = clean(capped);
  const rounded = applyTotalRounding(total, grading);
  const row = scaleRowFor(rounded, grading.scale);
  const letter = row?.letter ?? 'F';

  return {
    enrollmentId: enrollment.id,
    components: componentResults,
    earned: clean(raw),
    possibleSoFar: clean(componentResults.reduce((acc, c) => acc + c.possibleSoFar, 0)),
    totalAdjustment,
    total,
    rounded,
    letter,
    gradePoints: row?.points ?? 0,
    suffix: suffixFor(letter),
    finalLetter: finalLetterOf(enrollment, letter),
  };
}
