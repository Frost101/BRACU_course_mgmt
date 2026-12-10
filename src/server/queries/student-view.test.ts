import { describe, expect, it } from 'vitest';
import { predict, requiredForGrades } from '@/lib/grading';
import { DEFAULT_COURSE_SETTINGS, parseCourseSettings, type PortalSettings } from '@/lib/settings/course-settings';
import { computeBundle, type BundleStudent, type CourseBundle } from './course-bundle';
import { buildStudentView, MIN_MARKS_FOR_AVERAGE } from './student-view';

const ME = 'enr-me';
const INSTITUTION = 'Example University';

type Person = { enrollmentId: string; studentId: string; studentCode: string; name: string; email: string; status?: 'active' | 'withdrawn' };

const PEOPLE: Person[] = [
  { enrollmentId: ME, studentId: 'stu-me', studentCode: '24410001', name: 'Maya Sentinel', email: 'maya.sentinel@example.edu' },
  { enrollmentId: 'enr-b', studentId: 'stu-b', studentCode: '24410002', name: 'Bilal Otherwise', email: 'bilal.otherwise@example.edu' },
  { enrollmentId: 'enr-c', studentId: 'stu-c', studentCode: '24410003', name: 'Chitra Distinct', email: 'chitra.distinct@example.edu' },
  { enrollmentId: 'enr-d', studentId: 'stu-d', studentCode: '24410004', name: 'Dewan Unique', email: 'dewan.unique@example.edu' },
  { enrollmentId: 'enr-e', studentId: 'stu-e', studentCode: '24410005', name: 'Eshita Apart', email: 'eshita.apart@example.edu' },
  { enrollmentId: 'enr-f', studentId: 'stu-f', studentCode: '24410006', name: 'Farhan Elsewhere', email: 'farhan.elsewhere@example.edu' },
  { enrollmentId: 'enr-g', studentId: 'stu-g', studentCode: '24410007', name: 'Gulnar Beyond', email: 'gulnar.beyond@example.edu' },
  { enrollmentId: 'enr-w', studentId: 'stu-w', studentCode: '24410008', name: 'Hasan Withdrawn', email: 'hasan.withdrawn@example.edu', status: 'withdrawn' },
];

const ACTIVE_IDS = PEOPLE.filter((p) => p.status !== 'withdrawn').map((p) => p.enrollmentId);

const SECRET_ITEM_IDS = ['item-unpub-quiz', 'item-final-secret', 'item-grace-secret'];
const SECRET_ITEM_NAMES = ['Unpublished Quiz Five', 'Final Secret Question', 'Secret Grace'];
const HIDDEN_REASONS = ['Hidden penalty reason ZZZ', 'Academic integrity: Integrity Title Alpha'];
const OTHER_ADJUSTMENT_REASON = 'Other student reason QQQ';
const INTEGRITY_STRINGS = ['Integrity Title Alpha', 'Integrity Title Beta', 'https://example.edu/similarity/alpha', 'https://example.edu/similarity/beta', 'staff only note alpha'];

function scoresFor(base: number): Array<[string, number]> {
  return ACTIVE_IDS.map((id, index): [string, number] => [id, base + index]);
}

type BundleOptions = { portal?: Partial<PortalSettings>; hiddenBonus?: boolean };

function makeBundle(options: BundleOptions = {}): CourseBundle {
  const settings = parseCourseSettings({
    ...DEFAULT_COURSE_SETTINGS,
    portal: { ...DEFAULT_COURSE_SETTINGS.portal, ...options.portal },
  });

  const students: BundleStudent[] = PEOPLE.map((p, index) => ({
    enrollmentId: p.enrollmentId,
    studentId: p.studentId,
    studentCode: p.studentCode,
    name: p.name,
    email: p.email,
    serial: index + 1,
    status: p.status ?? 'active',
    specialGrade: null,
    note: 'staff only note',
    hasPassword: true,
    lastLoginAt: 1_790_000_000_000,
  }));

  const item = (id: string, componentId: string, name: string, maxMarks: number, published: boolean, position: number, kind: 'regular' | 'bonus' = 'regular') => ({
    id,
    componentId,
    name,
    maxMarks,
    kind,
    published,
    position,
    coTag: null,
    date: null,
  });

  const items: CourseBundle['items'] = [
    item('item-q1', 'comp-quiz', 'Quiz 1', 20, true, 0),
    item('item-q2', 'comp-quiz', 'Quiz 2', 20, true, 1),
    item('item-q3', 'comp-quiz', 'Quiz 3', 20, true, 2),
    item('item-q4', 'comp-quiz', 'Quiz 4', 20, true, 3),
    item('item-unpub-quiz', 'comp-quiz', 'Unpublished Quiz Five', 20, false, 4),
    item('item-m1', 'comp-mid', 'Midterm Q1', 30, true, 5),
    item('item-final-secret', 'comp-final', 'Final Secret Question', 50, false, 6),
  ];
  if (options.hiddenBonus !== false) items.push(item('item-grace-secret', 'comp-final', 'Secret Grace', 2, false, 7, 'bonus'));

  const marks: CourseBundle['marks'] = [];
  const addMarks = (itemId: string, entries: Array<[string, number]>) => {
    for (const [enrollmentId, score] of entries) marks.push({ itemId, enrollmentId, score });
  };
  addMarks('item-q1', scoresFor(10));
  addMarks('item-q2', scoresFor(8));
  addMarks('item-q3', scoresFor(12));
  addMarks('item-q4', scoresFor(5).slice(0, 4));
  addMarks('item-unpub-quiz', scoresFor(15));
  addMarks('item-m1', scoresFor(18).slice(0, MIN_MARKS_FOR_AVERAGE));
  addMarks('item-final-secret', scoresFor(30));
  if (options.hiddenBonus !== false) addMarks('item-grace-secret', scoresFor(1).map(([id]) => [id, 2]));

  return {
    course: {
      id: 'course-1',
      code: 'CSE220',
      title: 'Data Structures',
      section: '1',
      semester: 'Fall 2026',
      department: 'CSE',
      facultyName: 'Dr. Example Faculty',
      archived: false,
      createdAt: 1_780_000_000_000,
      updatedAt: 1_780_000_000_000,
    },
    settings,
    students,
    components: [
      { id: 'comp-quiz', name: 'Quiz', weight: 20, aggregation: 'best_n', bestN: 3, capAtWeight: true, decimals: null, position: 0 },
      { id: 'comp-mid', name: 'Midterm', weight: 30, aggregation: 'sum', bestN: null, capAtWeight: true, decimals: 2, position: 1 },
      { id: 'comp-final', name: 'Final', weight: 50, aggregation: 'sum', bestN: null, capAtWeight: false, decimals: 2, position: 2 },
    ],
    items,
    marks,
    sessions: [
      { id: 'ses-1', date: '2026-09-06', label: 'Lec-1', topic: 'Secret staff topic', counts: true, position: 0 },
      { id: 'ses-2', date: '2026-09-08', label: 'Lec-2', topic: null, counts: true, position: 1 },
      { id: 'ses-3', date: '2026-09-13', label: 'Lec-3', topic: null, counts: true, position: 2 },
      { id: 'ses-x', date: '2026-09-15', label: 'Lab', topic: null, counts: false, position: 3 },
    ],
    attendance: [
      { sessionId: 'ses-1', enrollmentId: ME, statusKey: 'P' },
      { sessionId: 'ses-2', enrollmentId: ME, statusKey: 'A' },
      { sessionId: 'ses-1', enrollmentId: 'enr-b', statusKey: 'A' },
      { sessionId: 'ses-2', enrollmentId: 'enr-b', statusKey: 'L' },
      { sessionId: 'ses-1', enrollmentId: 'enr-c', statusKey: 'S' },
    ],
    adjustments: [
      { id: 'adj-mine-visible', enrollmentId: ME, componentId: null, points: 1, visibleToStudent: true, reason: 'Participation bonus visible', integrityCaseId: null, date: '2026-10-07', createdAt: 1_780_000_000_000, createdBy: 'staff-1' },
      { id: 'adj-mine-hidden', enrollmentId: ME, componentId: 'comp-quiz', points: -2, visibleToStudent: false, reason: 'Hidden penalty reason ZZZ', integrityCaseId: 'case-me', date: '2026-10-08', createdAt: 1_780_000_000_000, createdBy: 'staff-1' },
      { id: 'adj-mine-linked', enrollmentId: ME, componentId: 'comp-mid', points: -1, visibleToStudent: false, reason: 'Academic integrity: Integrity Title Alpha', integrityCaseId: 'case-me', date: '2026-10-08', createdAt: 1_780_000_000_000, createdBy: 'staff-1' },
      { id: 'adj-other-visible', enrollmentId: 'enr-b', componentId: null, points: 3, visibleToStudent: true, reason: OTHER_ADJUSTMENT_REASON, integrityCaseId: null, date: '2026-10-09', createdAt: 1_780_000_000_000, createdBy: 'staff-1' },
    ],
    integrityCases: [
      { id: 'case-me', enrollmentId: ME, itemId: 'item-q1', title: 'Integrity Title Alpha', similarity: 61, aiPercent: 20, link: 'https://example.edu/similarity/alpha', status: 'penalized', penaltyPoints: 2, penaltyComponentId: 'comp-quiz', note: 'staff only note alpha', createdAt: 1_780_000_000_000, updatedAt: 1_780_000_000_000 },
      { id: 'case-other', enrollmentId: 'enr-b', itemId: null, title: 'Integrity Title Beta', similarity: 40, aiPercent: null, link: 'https://example.edu/similarity/beta', status: 'open', penaltyPoints: null, penaltyComponentId: null, note: null, createdAt: 1_780_000_000_000, updatedAt: 1_780_000_000_000 },
    ],
  };
}

const ALL_ON = { visible: true, showAttendance: true, showClassAverage: true, showRunningTotal: true, showGrade: true, showPredictor: true, showAdjustments: true } as const;

function view(options: BundleOptions = {}) {
  const result = buildStudentView(makeBundle(options), ME, { institutionName: INSTITUTION });
  if (result === null) throw new Error('expected a view');
  return result;
}

describe('buildStudentView isolation', () => {
  const portals: Array<[string, Partial<PortalSettings>]> = [
    ['everything on', ALL_ON],
    ['defaults', {}],
    ['everything off', { showAttendance: false, showClassAverage: false, showRunningTotal: false, showGrade: false, showPredictor: false, showAdjustments: false }],
  ];

  it.each(portals)('holds no other student data with %s', (_name, portal) => {
    const json = JSON.stringify(view({ portal }));
    for (const person of PEOPLE.filter((p) => p.enrollmentId !== ME)) {
      expect(json).not.toContain(person.enrollmentId);
      expect(json).not.toContain(person.studentId);
      expect(json).not.toContain(person.studentCode);
      expect(json).not.toContain(person.name);
      expect(json).not.toContain(person.email);
    }
    expect(json).not.toContain('stu-me');
    expect(json).not.toContain('maya.sentinel@example.edu');
    expect(json).not.toContain('staff only note');
  });

  it.each(portals)('holds no unpublished item ids or names with %s', (_name, portal) => {
    const json = JSON.stringify(view({ portal }));
    for (const id of SECRET_ITEM_IDS) expect(json).not.toContain(id);
    for (const name of SECRET_ITEM_NAMES) expect(json).not.toContain(name);
  });

  it.each(portals)('holds no hidden adjustments, other adjustments or integrity data with %s', (_name, portal) => {
    const json = JSON.stringify(view({ portal }));
    for (const reason of HIDDEN_REASONS) expect(json).not.toContain(reason);
    expect(json).not.toContain(OTHER_ADJUSTMENT_REASON);
    for (const text of INTEGRITY_STRINGS) expect(json).not.toContain(text);
    expect(json).not.toContain('case-me');
    expect(json).not.toContain('case-other');
    expect(json).not.toContain('adj-mine-hidden');
    expect(json).not.toContain('adj-mine-linked');
    expect(json).not.toContain('adj-mine-visible');
    expect(json).not.toContain('integrity');
    expect(json).not.toContain('Secret staff topic');
    expect(json).not.toContain('createdBy');
  });

  it('holds only its own data when it is the student view of a different enrollment', () => {
    const bundle = makeBundle({ portal: ALL_ON });
    const other = buildStudentView(bundle, 'enr-b', { institutionName: INSTITUTION });
    if (other === null) throw new Error('expected a view');
    const json = JSON.stringify(other);
    expect(json).toContain('Bilal Otherwise');
    expect(json).toContain(OTHER_ADJUSTMENT_REASON);
    expect(json).not.toContain('Maya Sentinel');
    expect(json).not.toContain('24410001');
    expect(json).not.toContain(ME);
    expect(json).not.toContain('Participation bonus visible');
    for (const text of INTEGRITY_STRINGS) expect(json).not.toContain(text);
  });

  it('returns null when the enrollment is not in the bundle', () => {
    expect(buildStudentView(makeBundle(), 'enr-missing', { institutionName: INSTITUTION })).toBeNull();
    expect(buildStudentView(makeBundle(), '', { institutionName: INSTITUTION })).toBeNull();
  });

  it('survives a JSON round trip, so only plain data crosses to the client', () => {
    const v = view({ portal: ALL_ON });
    expect(JSON.parse(JSON.stringify(v))).toEqual(v);
  });
});

describe('buildStudentView content', () => {
  it('describes the course and the student', () => {
    const v = view({ portal: { announcement: 'Quiz next week.' } });
    expect(v.course).toEqual({
      id: 'course-1',
      code: 'CSE220',
      title: 'Data Structures',
      section: '1',
      semester: 'Fall 2026',
      facultyName: 'Dr. Example Faculty',
      institutionName: INSTITUTION,
      announcement: 'Quiz next week.',
    });
    expect(v.student).toEqual({ name: 'Maya Sentinel', studentCode: '24410001' });
    expect(v.status).toBe('active');
    expect(v.flags).not.toHaveProperty('announcement');
    expect(v.flags.showPredictor).toBe(true);
  });

  it('lists only published items per component, in position order', () => {
    const v = view();
    expect(v.components.map((c) => c.name)).toEqual(['Quiz', 'Midterm', 'Final']);
    expect(v.components[0]?.items.map((i) => i.name)).toEqual(['Quiz 1', 'Quiz 2', 'Quiz 3', 'Quiz 4']);
    expect(v.components[1]?.items.map((i) => i.name)).toEqual(['Midterm Q1']);
    expect(v.components[2]?.items).toEqual([]);
  });

  it('gives the student own scores, counted markers for best N, and null for a missing mark', () => {
    const v = view();
    const quiz = v.components[0];
    const scores = Object.fromEntries((quiz?.items ?? []).map((i) => [i.name, i.score]));
    expect(scores).toEqual({ 'Quiz 1': 10, 'Quiz 2': 8, 'Quiz 3': 12, 'Quiz 4': 5 });
    const counted = (quiz?.items ?? []).filter((i) => i.counted).map((i) => i.name).sort();
    expect(counted).toEqual(['Quiz 1', 'Quiz 2', 'Quiz 3']);
    expect(quiz?.aggregation).toBe('best_n');
    expect(quiz?.bestN).toBe(3);

    const bundle = makeBundle();
    bundle.marks = bundle.marks.filter((m) => !(m.itemId === 'item-q2' && m.enrollmentId === ME));
    const blank = buildStudentView(bundle, ME, { institutionName: INSTITUTION });
    expect(blank?.components[0]?.items.find((i) => i.name === 'Quiz 2')?.score).toBeNull();
  });

  it('marks the attendance sessions, held or not, with the student own status', () => {
    const v = view();
    expect(v.attendance?.sessions).toEqual([
      { date: '2026-09-06', label: 'Lec-1', held: true, statusKey: 'P' },
      { date: '2026-09-08', label: 'Lec-2', held: true, statusKey: 'A' },
      { date: '2026-09-13', label: 'Lec-3', held: false, statusKey: null },
    ]);
    expect(v.attendance?.threshold).toBe(70);
    expect(v.attendance?.statuses.map((s) => s.key)).toEqual(['P', 'A', 'L', 'S']);
    expect(v.attendance?.summary.enrollmentId).toBe(ME);
    expect(v.attendance?.summary.percent).toBe(50);
  });
});

describe('buildStudentView portal flags', () => {
  it('shows class averages only for published items with 5 or more marks, and only when allowed', () => {
    const v = view({ portal: { showClassAverage: true } });
    const byName = Object.fromEntries(v.components.flatMap((c) => c.items).map((i) => [i.name, i.classAverage]));
    const expectedQ1 = scoresFor(10).reduce((sum, [, score]) => sum + score, 0) / ACTIVE_IDS.length;
    expect(byName['Quiz 1']).toBeCloseTo(expectedQ1, 6);
    expect(byName['Quiz 4']).toBeNull();
    const expectedM1 = scoresFor(18).slice(0, 5).reduce((sum, [, score]) => sum + score, 0) / 5;
    expect(byName['Midterm Q1']).toBeCloseTo(expectedM1, 6);

    const off = view({ portal: { showClassAverage: false } });
    expect(off.components.flatMap((c) => c.items).every((i) => i.classAverage === null)).toBe(true);
  });

  it('drops the class average when the 5th mark is missing', () => {
    const bundle = makeBundle({ portal: { showClassAverage: true } });
    bundle.marks = bundle.marks.filter((m) => !(m.itemId === 'item-m1' && m.enrollmentId === 'enr-e'));
    const v = buildStudentView(bundle, ME, { institutionName: INSTITUTION });
    expect(v?.components[1]?.items[0]?.classAverage).toBeNull();
  });

  it('shows the grade only with showGrade', () => {
    expect(view({ portal: { showGrade: false } }).grade).toBeUndefined();
    const v = view({ portal: { showGrade: true } });
    expect(v.grade).toBeDefined();
    const { grades } = computeBundle(makeBundle({ portal: { showGrade: true } }), 'student');
    const mine = grades.results[ME];
    expect(v.grade).toEqual({ total: mine?.total, rounded: mine?.rounded, letter: mine?.letter, finalLetter: mine?.finalLetter, gradePoints: mine?.gradePoints });
  });

  it('shows the running total only with showRunningTotal', () => {
    expect(view({ portal: { showRunningTotal: false } }).totals).toBeUndefined();
    const v = view({ portal: { showRunningTotal: true } });
    expect(v.totals?.possibleSoFar).toBeGreaterThan(0);
    expect(typeof v.totals?.earned).toBe('number');
  });

  it('shows attendance only with showAttendance', () => {
    expect(view({ portal: { showAttendance: false } }).attendance).toBeUndefined();
    expect(view({ portal: { showAttendance: true } }).attendance).toBeDefined();
  });

  it('shows only visible adjustments, with the component name, and only with showAdjustments', () => {
    expect(view({ portal: { showAdjustments: false } }).adjustments).toBeUndefined();
    const v = view({ portal: { showAdjustments: true } });
    expect(v.adjustments).toEqual([{ points: 1, reason: 'Participation bonus visible', componentName: null, date: '2026-10-07' }]);
    expect(v.bonus).toEqual({ points: 1, effect: 1, targets: [{ name: 'Course total', points: 1, effect: 1 }] });
  });

  it('gives each component its own marks before weighting, with visible points only', () => {
    const v = view();
    expect(v.components[0]?.raw).toEqual({ earned: 30, outOf: 60, points: 0 }); // best 3 of 12, 10, 8 out of 3 x 20
    expect(v.components[1]?.raw).toEqual({ earned: 18, outOf: 30, points: 0 });

    const base = { enrollmentId: ME, visibleToStudent: true, integrityCaseId: null, createdAt: 1_780_000_000_000, createdBy: 'staff-1', date: '2026-10-09' };
    const bonus = { ...base, id: 'adj-quiz-bonus', componentId: 'comp-quiz', points: 1.5, reason: 'Quiz bonus' };
    const shown = makeBundle({ portal: { showAdjustments: true } });
    shown.adjustments.push(bonus);
    expect(buildStudentView(shown, ME, { institutionName: INSTITUTION })?.components[0]?.raw).toEqual({ earned: 31.5, outOf: 60, points: 1.5 });

    const quiet = makeBundle({ portal: { showAdjustments: false } });
    quiet.adjustments.push(bonus);
    expect(buildStudentView(quiet, ME, { institutionName: INSTITUTION })?.components[0]?.raw).toEqual({ earned: 31.5, outOf: 60, points: 0 });
  });

  it('lists adjustments newest date first', () => {
    const bundle = makeBundle({ portal: { showAdjustments: true } });
    const base = { enrollmentId: ME, componentId: null, visibleToStudent: true, integrityCaseId: null, createdAt: 1_780_000_000_000, createdBy: 'staff-1' };
    bundle.adjustments.push(
      { ...base, id: 'adj-old', points: 2, reason: 'Older', date: '2026-09-01' },
      { ...base, id: 'adj-new', points: -1, reason: 'Newer', date: '2026-10-20' },
      { ...base, id: 'adj-tie', points: 3, reason: 'Same day, added later', date: '2026-10-07' },
    );
    const v = buildStudentView(bundle, ME, { institutionName: INSTITUTION });
    expect(v?.adjustments?.map((a) => a.reason)).toEqual(['Newer', 'Same day, added later', 'Participation bonus visible', 'Older']);
    expect(v?.adjustments?.map((a) => a.date)).toEqual(['2026-10-20', '2026-10-07', '2026-10-07', '2026-09-01']);
  });

  it('passes today to the attendance block only when given', () => {
    expect(view({ portal: { showAttendance: true } }).attendance?.today).toBeNull();
    const withToday = buildStudentView(makeBundle({ portal: { showAttendance: true } }), ME, { institutionName: INSTITUTION, today: '2026-11-05' });
    expect(withToday?.attendance?.today).toBe('2026-11-05');
  });

  it('shows the predictor only with showPredictor', () => {
    expect(view({ portal: { showPredictor: false } }).predictor).toBeUndefined();
    expect(view({ portal: { showPredictor: true } }).predictor).toBeDefined();
  });
});

describe('buildStudentView predictor', () => {
  it('uses anonymous hidden items and anonymous adjustments', () => {
    const p = view({ portal: ALL_ON }).predictor;
    if (p === undefined) throw new Error('expected predictor');
    const hidden = p.items.filter((i) => !i.published);
    expect(hidden.map((i) => i.id)).toEqual(['hidden-1', 'hidden-2']);
    expect(hidden.every((i) => i.name === '' && i.kind === 'regular')).toBe(true);
    expect(hidden.map((i) => [i.componentId, i.maxMarks])).toEqual([['comp-quiz', 20], ['comp-final', 50]]);
    expect(p.items.filter((i) => i.published).map((i) => i.id)).toEqual(['item-q1', 'item-q2', 'item-q3', 'item-q4', 'item-m1']);
    expect(p.items.some((i) => i.kind === 'bonus')).toBe(false);
    expect(Object.keys(p.marks).sort()).toEqual(['item-m1', 'item-q1', 'item-q2', 'item-q3', 'item-q4']);
    expect(p.adjustments).toEqual([{ id: 'adj-1', enrollmentId: ME, componentId: null, points: 1, visibleToStudent: true }]);
    expect(p.enrollment).toEqual({ id: ME, status: 'active', specialGrade: null });
    expect(p.components.map((c) => c.id)).toEqual(['comp-quiz', 'comp-mid', 'comp-final']);
    expect(Object.keys(p.defaults).sort()).toEqual(['comp-final', 'comp-mid', 'comp-quiz']);
  });

  it('reproduces the student total when every hidden item scores 0 and no hidden item is a bonus', () => {
    const bundle = makeBundle({ portal: ALL_ON, hiddenBonus: false });
    const v = buildStudentView(bundle, ME, { institutionName: INSTITUTION });
    const p = v?.predictor;
    if (p === undefined) throw new Error('expected predictor');
    const zero = Object.fromEntries(p.components.map((c) => [c.id, 0]));
    const predicted = predict({ enrollment: p.enrollment, components: p.components, items: p.items, marks: p.marks, adjustments: p.adjustments, grading: p.grading, pcts: zero });
    const { grades } = computeBundle(bundle, 'student');
    const actual = grades.results[ME];
    expect(actual).toBeDefined();
    expect(predicted.total).toBeCloseTo(actual?.total ?? NaN, 9);
    expect(predicted.rounded).toBe(actual?.rounded);
    expect(predicted.letter).toBe(actual?.letter);
  });

  it('predicts more when hidden work scores higher, and feeds requiredForGrades', () => {
    const p = view({ portal: ALL_ON }).predictor;
    if (p === undefined) throw new Error('expected predictor');
    const input = { enrollment: p.enrollment, components: p.components, items: p.items, marks: p.marks, adjustments: p.adjustments, grading: p.grading };
    const low = predict({ ...input, pcts: { 'comp-quiz': 0, 'comp-mid': 0, 'comp-final': 0 } });
    const high = predict({ ...input, pcts: { 'comp-quiz': 1, 'comp-mid': 1, 'comp-final': 1 } });
    expect(high.total).toBeGreaterThan(low.total);
    const needs = requiredForGrades(input);
    expect(needs.length).toBe(p.grading.scale.length);
    expect(needs.every((n) => ['secured', 'reachable', 'unreachable'].includes(n.status))).toBe(true);
  });

  it('does not change the bundle it reads', () => {
    const bundle = makeBundle({ portal: ALL_ON });
    const before = JSON.stringify(bundle);
    buildStudentView(bundle, ME, { institutionName: INSTITUTION });
    expect(JSON.stringify(bundle)).toBe(before);
  });
});
