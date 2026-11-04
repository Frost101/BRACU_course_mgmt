import { computeStudentResult } from './student';
import { computeStat } from './stats';
import { clean } from './round';
import type {
  Audience,
  CourseResults,
  GAdjustment,
  GComponent,
  GEnrollment,
  GItem,
  GMark,
  GradingConfig,
  MarkMap,
  Stat,
  StudentResult,
} from './types';

export type CourseResultsInput = {
  enrollments: GEnrollment[];
  components: GComponent[];
  items: GItem[];
  marks: GMark[];
  adjustments: GAdjustment[];
  grading: GradingConfig;
  audience: Audience;
};

function groupBy<T>(rows: T[], keyOf: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

function marksByEnrollment(marks: GMark[]): Map<string, MarkMap> {
  const result = new Map<string, MarkMap>();
  for (const mark of marks) {
    const map = result.get(mark.enrollmentId) ?? {};
    map[mark.itemId] = mark.score;
    result.set(mark.enrollmentId, map);
  }
  return result;
}

function itemStats(items: GItem[], active: GEnrollment[], marksOf: Map<string, MarkMap>, audience: Audience) {
  const stats: Record<string, Stat> = {};
  for (const item of items) {
    if (audience === 'student' && !item.published) continue;
    const values: number[] = [];
    for (const enrollment of active) {
      const score = marksOf.get(enrollment.id)?.[item.id];
      if (score !== undefined) values.push(score);
    }
    stats[item.id] = computeStat(values);
  }
  return stats;
}

function distributionOf(grading: GradingConfig, withLetter: StudentResult[]) {
  const letters = [...grading.scale].sort((a, b) => b.min - a.min).map((row) => row.letter);
  const distribution = letters.map((letter) => {
    const count = withLetter.filter((r) => r.letter === letter).length;
    const percent = withLetter.length === 0 ? null : clean((count * 100) / withLetter.length);
    return { letter, count, percent };
  });
  return { distribution, withLetterCount: withLetter.length };
}

export function computeCourseResults(input: CourseResultsInput): CourseResults {
  const { enrollments, components, items, grading, audience } = input;
  const marksOf = marksByEnrollment(input.marks);
  const adjustmentsOf = groupBy(input.adjustments, (a) => a.enrollmentId);

  const results: Record<string, StudentResult> = {};
  for (const enrollment of enrollments) {
    results[enrollment.id] = computeStudentResult({
      enrollment,
      components,
      items,
      marks: marksOf.get(enrollment.id) ?? {},
      adjustments: adjustmentsOf.get(enrollment.id) ?? [],
      grading,
      audience,
    });
  }

  const active = enrollments.filter((e) => e.status === 'active');
  const resultsOf = (list: GEnrollment[]) =>
    list.flatMap((e) => {
      const result = results[e.id];
      return result ? [result] : [];
    });
  const activeResults = resultsOf(active);

  const componentStats: Record<string, Stat> = {};
  for (const component of components) {
    const scores = activeResults.flatMap((r) => {
      const found = r.components.find((c) => c.componentId === component.id);
      return found ? [found.score] : [];
    });
    componentStats[component.id] = computeStat(scores);
  }

  const withSpecial = (grade: 'I' | 'P') => active.filter((e) => e.specialGrade === grade).length;
  const lettered = resultsOf(active.filter((e) => e.specialGrade === null));
  const { distribution, withLetterCount } = distributionOf(grading, lettered);

  return {
    results,
    itemStats: itemStats(items, active, marksOf, audience),
    componentStats,
    totalStats: computeStat(activeResults.map((r) => r.total)),
    distribution,
    specialCounts: {
      W: enrollments.filter((e) => e.status === 'withdrawn').length,
      I: withSpecial('I'),
      P: withSpecial('P'),
    },
    withLetterCount,
  };
}
