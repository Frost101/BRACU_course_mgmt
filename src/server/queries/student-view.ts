import 'server-only';
import type { StudentAttendance } from '@/lib/attendance';
import {
  computeComponentMarks,
  defaultPredictorPcts,
  summarizeBonus,
  type Aggregation,
  type GAdjustment,
  type GComponent,
  type GEnrollment,
  type GItem,
  type GradingConfig,
} from '@/lib/grading';
import type { PortalSettings } from '@/lib/settings/course-settings';
import { computeBundle, type CourseBundle } from './course-bundle';

/** Fewest entered marks before a class average is shown for an item. */
export const MIN_MARKS_FOR_AVERAGE = 5;

export type StudentViewItem = {
  id: string;
  name: string;
  maxMarks: number;
  kind: 'regular' | 'bonus';
  /** Null when no mark is entered (it counts as 0). */
  score: number | null;
  counted: boolean;
  classAverage: number | null;
};

export type StudentViewComponent = {
  id: string;
  name: string;
  weight: number;
  aggregation: Aggregation;
  bestN: number | null;
  score: number;
  possibleSoFar: number;
  /**
   * The component in its own marks before weighting (midterm questions out of 30 next to a weight of 25).
   * `points` is the bonus or penalty inside `earned`, 0 when bonus and penalties are hidden from the portal.
   * Null when the component has no regular items with marks to give.
   */
  raw: { earned: number; outOf: number; points: number } | null;
  items: StudentViewItem[];
};

/**
 * Inputs for predict() and requiredForGrades() in @/lib/grading. `marks` maps item id to score.
 * Unpublished regular items appear as anonymous items with ids 'hidden-1', 'hidden-2', and so on.
 */
export type StudentPredictor = {
  enrollment: GEnrollment;
  components: GComponent[];
  items: GItem[];
  marks: Record<string, number>;
  adjustments: GAdjustment[];
  grading: GradingConfig;
  defaults: Record<string, number>;
};

export type StudentView = {
  course: {
    id: string;
    code: string;
    title: string;
    section: string;
    semester: string;
    facultyName: string;
    institutionName: string;
    announcement: string;
  };
  student: { name: string; studentCode: string };
  status: 'active' | 'withdrawn';
  flags: Omit<PortalSettings, 'announcement'>;
  attendance?: {
    sessions: Array<{ date: string; label: string; held: boolean; statusKey: string | null }>;
    statuses: Array<{ key: string; code: string; label: string; color: string; credit: number; excludeFromTotal: boolean }>;
    summary: StudentAttendance;
    threshold: number;
    note: string;
    /** Today in the app time zone (YYYY-MM-DD), or null when the caller did not pass it. */
    today: string | null;
  };
  components: StudentViewComponent[];
  totals?: { earned: number; possibleSoFar: number };
  grade?: { total: number; rounded: number; letter: string; finalLetter: string; gradePoints: number };
  /** Newest first. `date` is YYYY-MM-DD. */
  adjustments?: Array<{ points: number; reason: string; componentName: string | null; date: string }>;
  /** Set with `adjustments` when there is at least one. `effect` is what the points add to the course total. */
  bonus?: { points: number; effect: number; targets: Array<{ name: string; points: number; effect: number }> };
  predictor?: StudentPredictor;
};

/**
 * The only data a student (or the staff preview) receives. Computed with the student audience, so it holds
 * this enrollment's own data and published items only: no other students, no unpublished item names or ids,
 * no hidden adjustments, no integrity cases, no staff-only fields. Returns null when the enrollment is not in the bundle.
 */
export function buildStudentView(
  bundle: CourseBundle,
  enrollmentId: string,
  opts: { institutionName: string; /** Today as YYYY-MM-DD in the app time zone, for marking today in the calendar. */ today?: string },
): StudentView | null {
  const me = bundle.students.find((s) => s.enrollmentId === enrollmentId);
  if (!me) return null;

  const { grades, attendance } = computeBundle(bundle, 'student');
  const result = grades.results[enrollmentId];
  const summary = attendance.students[enrollmentId];
  if (!result || !summary) return null;

  const portal = bundle.settings.portal;
  const { announcement, ...flags } = portal;
  const componentNames = new Map(bundle.components.map((c) => [c.id, c.name]));
  const published = bundle.items.filter((i) => i.published);
  const myMarks = new Map(bundle.marks.filter((m) => m.enrollmentId === enrollmentId).map((m) => [m.itemId, m.score]));
  const myAdjustments = bundle.adjustments.filter((a) => a.enrollmentId === enrollmentId && a.visibleToStudent);
  const myMarkMap = Object.fromEntries(myMarks);

  const components: StudentViewComponent[] = bundle.components.map((component) => {
    const computed = result.components.find((c) => c.componentId === component.id);
    const items: StudentViewItem[] = published
      .filter((i) => i.componentId === component.id)
      .map((item) => {
        const itemResult = computed?.items.find((r) => r.itemId === item.id);
        const stat = grades.itemStats[item.id];
        const showAverage = portal.showClassAverage && stat !== undefined && stat.count >= MIN_MARKS_FOR_AVERAGE;
        return {
          id: item.id,
          name: item.name,
          maxMarks: item.maxMarks,
          kind: item.kind,
          score: itemResult?.score ?? null,
          counted: itemResult?.counted ?? false,
          classAverage: showAverage && stat ? stat.avg : null,
        };
      });
    const raw = computeComponentMarks({
      component,
      items: bundle.items,
      marks: myMarkMap,
      adjustments: myAdjustments,
      audience: 'student',
    });
    return {
      id: component.id,
      name: component.name,
      weight: component.weight,
      aggregation: component.aggregation,
      bestN: component.bestN,
      score: computed?.score ?? 0,
      possibleSoFar: computed?.possibleSoFar ?? 0,
      raw: raw === null ? null : { ...raw, points: portal.showAdjustments ? raw.points : 0 },
      items,
    };
  });

  const view: StudentView = {
    course: {
      id: bundle.course.id,
      code: bundle.course.code,
      title: bundle.course.title,
      section: bundle.course.section,
      semester: bundle.course.semester,
      facultyName: bundle.course.facultyName,
      institutionName: opts.institutionName,
      announcement,
    },
    student: { name: me.name, studentCode: me.studentCode },
    status: me.status,
    flags,
    components,
  };

  if (portal.showAttendance) {
    const held = new Set(attendance.heldSessionIds);
    const mine = new Map(bundle.attendance.filter((r) => r.enrollmentId === enrollmentId).map((r) => [r.sessionId, r.statusKey]));
    view.attendance = {
      sessions: bundle.sessions
        .filter((s) => s.counts)
        .map((s) => ({ date: s.date, label: s.label, held: held.has(s.id), statusKey: mine.get(s.id) ?? null })),
      statuses: bundle.settings.attendance.statuses.map((s) => ({
        key: s.key,
        code: s.code,
        label: s.label,
        color: s.color,
        credit: s.credit,
        excludeFromTotal: s.excludeFromTotal,
      })),
      summary,
      threshold: bundle.settings.attendance.threshold,
      note: bundle.settings.attendance.note,
      today: opts.today ?? null,
    };
  }

  if (portal.showRunningTotal) view.totals = { earned: result.earned, possibleSoFar: result.possibleSoFar };

  if (portal.showGrade) {
    view.grade = {
      total: result.total,
      rounded: result.rounded,
      letter: result.letter,
      finalLetter: result.finalLetter,
      gradePoints: result.gradePoints,
    };
  }

  if (portal.showAdjustments) {
    // Newest date first; rows with the same date keep the latest created first.
    view.adjustments = myAdjustments
      .map((a, index) => ({ a, index }))
      .sort((x, y) => (x.a.date === y.a.date ? y.index - x.index : x.a.date < y.a.date ? 1 : -1))
      .map(({ a }) => ({
        points: a.points,
        reason: a.reason,
        componentName: a.componentId === null ? null : (componentNames.get(a.componentId) ?? null),
        date: a.date,
      }));
    if (myAdjustments.length > 0) {
      const summary = summarizeBonus({
        components: bundle.components,
        items: bundle.items,
        marks: myMarkMap,
        adjustments: myAdjustments,
        audience: 'student',
      });
      view.bonus = {
        points: summary.points,
        effect: summary.effect,
        targets: summary.targets.map((t) => ({
          name: t.componentId === null ? 'Course total' : (componentNames.get(t.componentId) ?? 'Course total'),
          points: t.points,
          effect: t.effect,
        })),
      };
    }
  }

  if (portal.showPredictor) {
    let hidden = 0;
    const predictorItems: GItem[] = bundle.items.flatMap((item): GItem[] => {
      if (item.published) {
        return [{ id: item.id, componentId: item.componentId, name: item.name, maxMarks: item.maxMarks, kind: item.kind, published: true, position: item.position }];
      }
      if (item.kind !== 'regular') return [];
      hidden += 1;
      return [{ id: `hidden-${hidden}`, componentId: item.componentId, name: '', maxMarks: item.maxMarks, kind: 'regular', published: false, position: item.position }];
    });
    const predictorMarks: Record<string, number> = {};
    for (const item of published) {
      const score = myMarks.get(item.id);
      if (score !== undefined) predictorMarks[item.id] = score;
    }
    view.predictor = {
      enrollment: { id: me.enrollmentId, status: me.status, specialGrade: me.specialGrade },
      components: bundle.components.map((c) => ({ ...c })),
      items: predictorItems,
      marks: predictorMarks,
      adjustments: myAdjustments.map((a, index) => ({
        id: `adj-${index + 1}`,
        enrollmentId: a.enrollmentId,
        componentId: a.componentId,
        points: a.points,
        visibleToStudent: true,
      })),
      grading: structuredClone(bundle.settings.grading),
      defaults: defaultPredictorPcts(result),
    };
  }

  return view;
}
