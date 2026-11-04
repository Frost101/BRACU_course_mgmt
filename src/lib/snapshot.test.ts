import { describe, expect, it } from 'vitest';
import { DEFAULT_COURSE_SETTINGS } from './settings/course-settings';
import { COURSE_TEMPLATES } from './settings/templates';
import {
  MAX_COURSES,
  MAX_DATA_ROWS,
  MAX_LINK_LENGTH,
  MAX_STRING_LENGTH,
  MAX_STUDENTS,
  courseSnapshotSchema,
  fullBackupSchema,
  type CourseSnapshot,
} from './snapshot';

const bracu = COURSE_TEMPLATES.find((t) => t.id === 'bracu-theory');
if (!bracu) throw new Error('missing template');

type Draft = Omit<CourseSnapshot, 'settings'> & { settings: Record<string, unknown> };

function snapshot(overrides: Partial<Draft> = {}): Draft {
  return {
    version: 1,
    course: { code: 'CSE220', title: 'Data Structures', section: '17', semester: 'Fall 2026', department: 'CSE', facultyName: 'Test Teacher' },
    settings: {},
    components: bracu?.snapshot.components ?? [],
    items: bracu?.snapshot.items ?? [],
    sessions: [{ key: 'l1', date: '2026-10-04', label: 'Lec-1', topic: null, counts: true, position: 0 }],
    students: [{ key: 's1', studentCode: '21300001', name: 'Test Student', email: 'test.student@example.com' }],
    enrollments: [{ key: 'e1', studentKey: 's1', serial: 1, status: 'active', specialGrade: null, note: null }],
    marks: [{ itemKey: 'quiz-1', enrollmentKey: 'e1', score: 15 }],
    attendance: [{ sessionKey: 'l1', enrollmentKey: 'e1', statusKey: 'P' }],
    adjustments: [{ key: 'a1', enrollmentKey: 'e1', componentKey: 'quiz', points: -1, reason: 'Late', visibleToStudent: true, caseKey: 'c1' }],
    integrityCases: [
      {
        key: 'c1', enrollmentKey: 'e1', itemKey: 'quiz-1', title: 'Quiz 1 copy', similarity: 40, aiPercent: null,
        link: 'https://example.com/report', status: 'penalized', penaltyPoints: 1, penaltyComponentKey: 'quiz', note: null,
      },
    ],
    ...overrides,
  };
}

describe('courseSnapshotSchema', () => {
  it('accepts a template-built snapshot and fills the settings', () => {
    const parsed = courseSnapshotSchema.parse(snapshot());
    expect(parsed.settings).toEqual(DEFAULT_COURSE_SETTINGS);
    expect(parsed.components).toHaveLength(5);
    expect(parsed.items).toHaveLength(16);
  });

  it('repairs broken settings instead of failing', () => {
    const parsed = courseSnapshotSchema.parse(snapshot({ settings: { attendance: { threshold: 'high' }, grading: 5 } }));
    expect(parsed.settings).toEqual(DEFAULT_COURSE_SETTINGS);
  });

  it('accepts the optional kind and exportedAt, and rejects another version', () => {
    expect(courseSnapshotSchema.safeParse({ ...snapshot(), kind: 'course', exportedAt: 1_700_000_000_000 }).success).toBe(true);
    expect(courseSnapshotSchema.safeParse({ ...snapshot(), version: 2 }).success).toBe(false);
  });

  it('never carries password data', () => {
    const parsed = courseSnapshotSchema.parse({
      ...snapshot(),
      students: [{ key: 's1', studentCode: '21300001', name: 'Test Student', email: null, passwordHash: 'scrypt$x' }],
    });
    expect(JSON.stringify(parsed)).not.toContain('scrypt');
    expect(Object.keys(parsed.students[0] ?? {}).sort()).toEqual(['email', 'key', 'name', 'studentCode']);
  });

  it('rejects strings over 500 characters and links over 2000', () => {
    const long = 'x'.repeat(MAX_STRING_LENGTH + 1);
    expect(courseSnapshotSchema.safeParse(snapshot({ students: [{ key: 's1', studentCode: '1', name: long, email: null }] })).success).toBe(false);
    expect(courseSnapshotSchema.safeParse(snapshot({ adjustments: [{ key: 'a1', enrollmentKey: 'e1', componentKey: null, points: 1, reason: long, visibleToStudent: true }] })).success).toBe(false);

    const linked = (link: string) =>
      snapshot({
        integrityCases: [{ key: 'c1', enrollmentKey: 'e1', itemKey: null, title: 'T', similarity: null, aiPercent: null, link, status: 'open', penaltyPoints: null, penaltyComponentKey: null, note: null }],
        adjustments: [],
      });
    expect(courseSnapshotSchema.safeParse(linked(`https://e.com/${'a'.repeat(MAX_LINK_LENGTH - 14)}`)).success).toBe(true);
    expect(courseSnapshotSchema.safeParse(linked(`https://e.com/${'a'.repeat(MAX_LINK_LENGTH)}`)).success).toBe(false);
  });

  it('rejects more than 3000 students', () => {
    const students = Array.from({ length: MAX_STUDENTS + 1 }, (_, i) => ({ key: `s${i}`, studentCode: `${i}`, name: 'N', email: null }));
    expect(courseSnapshotSchema.safeParse(snapshot({ students, enrollments: [], marks: [], attendance: [], adjustments: [], integrityCases: [] })).success).toBe(false);
  });

  it('rejects more than 200000 marks or attendance rows', () => {
    const marks = Array.from({ length: MAX_DATA_ROWS + 1 }, (_, i) => ({ itemKey: 'quiz-1', enrollmentKey: `e${i}`, score: 1 }));
    expect(courseSnapshotSchema.safeParse(snapshot({ marks })).success).toBe(false);
    const attendance = Array.from({ length: MAX_DATA_ROWS + 1 }, (_, i) => ({ sessionKey: 'l1', enrollmentKey: `e${i}`, statusKey: 'P' }));
    expect(courseSnapshotSchema.safeParse(snapshot({ attendance })).success).toBe(false);
  });

  it('rejects references to keys that are not in the file', () => {
    const cases: Array<Partial<Draft>> = [
      { marks: [{ itemKey: 'nope', enrollmentKey: 'e1', score: 1 }] },
      { marks: [{ itemKey: 'quiz-1', enrollmentKey: 'nope', score: 1 }] },
      { attendance: [{ sessionKey: 'nope', enrollmentKey: 'e1', statusKey: 'P' }] },
      { attendance: [{ sessionKey: 'l1', enrollmentKey: 'e1', statusKey: 'ZZ' }] },
      { enrollments: [{ key: 'e1', studentKey: 'nope', serial: null, status: 'active', specialGrade: null, note: null }] },
      { adjustments: [{ key: 'a1', enrollmentKey: 'e1', componentKey: 'nope', points: 1, reason: '', visibleToStudent: true }] },
      { adjustments: [{ key: 'a1', enrollmentKey: 'e1', componentKey: null, points: 1, reason: '', visibleToStudent: true, caseKey: 'nope' }] },
    ];
    for (const patch of cases) expect(courseSnapshotSchema.safeParse(snapshot(patch)).success).toBe(false);
  });

  it('rejects duplicate keys, marks, attendance rows and student codes', () => {
    const dupMark = { itemKey: 'quiz-1', enrollmentKey: 'e1', score: 1 };
    expect(courseSnapshotSchema.safeParse(snapshot({ marks: [dupMark, dupMark] })).success).toBe(false);
    const dupAtt = { sessionKey: 'l1', enrollmentKey: 'e1', statusKey: 'P' };
    expect(courseSnapshotSchema.safeParse(snapshot({ attendance: [dupAtt, dupAtt] })).success).toBe(false);
    const component = bracu?.snapshot.components[0];
    expect(component && courseSnapshotSchema.safeParse(snapshot({ components: [component, component] })).success).toBe(false);
    const student = { key: 's2', studentCode: '21300001', name: 'Other', email: null };
    const students = [...snapshot().students, student];
    expect(courseSnapshotSchema.safeParse(snapshot({ students })).success).toBe(false);
  });

  it('rejects invalid values', () => {
    const items = (bracu?.snapshot.items ?? []).map((i, index) => (index === 0 ? { ...i, maxMarks: -1 } : i));
    expect(courseSnapshotSchema.safeParse(snapshot({ items })).success).toBe(false);
    const sessions = [{ key: 'l1', date: '04/10/2026', label: 'x', topic: null, counts: true, position: 0 }];
    expect(courseSnapshotSchema.safeParse(snapshot({ sessions })).success).toBe(false);
  });
});

describe('fullBackupSchema', () => {
  const backup = (courses: unknown[]) => ({ version: 1, kind: 'full', exportedAt: 1_700_000_000_000, courses });

  it('accepts up to 50 courses', () => {
    expect(fullBackupSchema.safeParse(backup([snapshot(), snapshot()])).success).toBe(true);
    expect(fullBackupSchema.safeParse(backup(Array.from({ length: MAX_COURSES }, () => snapshot()))).success).toBe(true);
  });

  it('rejects 51 courses, a wrong kind and an invalid course', () => {
    expect(fullBackupSchema.safeParse(backup(Array.from({ length: MAX_COURSES + 1 }, () => snapshot()))).success).toBe(false);
    expect(fullBackupSchema.safeParse({ ...backup([]), kind: 'course' }).success).toBe(false);
    expect(fullBackupSchema.safeParse(backup([{ ...snapshot(), marks: [{ itemKey: 'nope', enrollmentKey: 'e1', score: 1 }] }])).success).toBe(false);
  });
});
