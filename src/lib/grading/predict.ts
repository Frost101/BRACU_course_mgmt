import { computeStudentResult } from './student';
import { clean } from './round';
import type {
  GAdjustment,
  GComponent,
  GEnrollment,
  GItem,
  GradingConfig,
  MarkMap,
  StudentResult,
} from './types';

/** Used for a component when nothing is published yet. */
const FALLBACK_PCT = 0.7;
const BISECTION_STEPS = 50;
const SYNTHETIC_PREFIX = '__predict:';

export type PredictInput = {
  enrollment: GEnrollment;
  components: GComponent[];
  items: GItem[];
  /** itemId to score for this student. Scores of unpublished items are never used. */
  marks: MarkMap;
  adjustments: GAdjustment[];
  grading: GradingConfig;
};

export type PredictPcts = Record<string, number>;

export type RequiredForGrade = {
  letter: string;
  min: number;
  status: 'secured' | 'reachable' | 'unreachable';
  /** Percentage 0 to 100 of the unpublished work, rounded up to 0.1. Null unless reachable. */
  neededPercent: number | null;
};

function clampPct(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return FALLBACK_PCT;
  return Math.min(1, Math.max(0, value));
}

/** Default slider value per component: what the student earned of what was published. */
export function defaultPredictorPcts(result: StudentResult): PredictPcts {
  const pcts: PredictPcts = {};
  for (const c of result.components) {
    pcts[c.componentId] = c.possibleSoFar > 0 ? clean(Math.min(1, Math.max(0, c.score / c.possibleSoFar))) : FALLBACK_PCT;
  }
  return pcts;
}

/** Builds the hypothetical component and item set for one set of percentages. */
function hypothetical(input: PredictInput, pcts: PredictPcts) {
  const components: GComponent[] = [];
  const items: GItem[] = [];
  const marks: MarkMap = {};

  for (const component of input.components) {
    const own = input.items.filter((i) => i.componentId === component.id);
    const pct = clampPct(pcts[component.id]);

    if (!own.some((i) => i.kind === 'regular')) {
      const id = `${SYNTHETIC_PREFIX}${component.id}`;
      components.push({ ...component, aggregation: 'sum' });
      // Out of the weight, so adjustment points count as they are, the same as without the stand-in item.
      const outOf = component.weight > 0 ? component.weight : 1;
      items.push({ id, componentId: component.id, name: '', maxMarks: outOf, kind: 'regular', published: true, position: 0 });
      marks[id] = pct * outOf;
      continue;
    }

    components.push(component);
    for (const item of own) {
      if (item.published) {
        items.push(item);
        const score = input.marks[item.id];
        if (score !== undefined) marks[item.id] = score;
      } else if (item.kind === 'regular') {
        items.push({ ...item, published: true });
        marks[item.id] = pct * item.maxMarks;
      }
    }
  }
  return { components, items, marks };
}

function createPredictor(input: PredictInput): (pcts: PredictPcts) => StudentResult {
  const adjustments = input.adjustments.filter((a) => a.visibleToStudent);
  return (pcts) => {
    const { components, items, marks } = hypothetical(input, pcts);
    return computeStudentResult({
      enrollment: input.enrollment,
      components,
      items,
      marks,
      adjustments,
      grading: input.grading,
      audience: 'staff',
    });
  };
}

export function predict(input: PredictInput & { pcts: PredictPcts }): StudentResult {
  return createPredictor(input)(input.pcts);
}

export function requiredForGrades(input: PredictInput): RequiredForGrade[] {
  const run = createPredictor(input);
  const uniform = (pct: number): PredictPcts =>
    Object.fromEntries(input.components.map((c) => [c.id, pct]));
  const reaches = (min: number, pct: number) => run(uniform(pct)).rounded >= min;

  return [...input.grading.scale]
    .sort((a, b) => b.min - a.min)
    .map(({ letter, min }) => {
      if (reaches(min, 0)) return { letter, min, status: 'secured', neededPercent: null };
      if (!reaches(min, 1)) return { letter, min, status: 'unreachable', neededPercent: null };
      let lo = 0;
      let hi = 1;
      for (let step = 0; step < BISECTION_STEPS; step += 1) {
        const mid = (lo + hi) / 2;
        if (reaches(min, mid)) hi = mid;
        else lo = mid;
      }
      // hi can sit a hair above the true threshold, so trim noise before rounding up to 0.1.
      const neededPercent = Math.min(100, Math.ceil(Number((hi * 1000).toFixed(6))) / 10);
      return { letter, min, status: 'reachable', neededPercent };
    });
}
