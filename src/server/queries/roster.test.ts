import { describe, expect, it } from 'vitest';
import { DEFAULT_COURSE_SETTINGS } from '@/lib/settings/course-settings';
import type { CourseBundle } from './course-bundle';
import { buildRosterRows, enrollmentsWithData } from './roster';

function bundle(overrides: Partial<CourseBundle> = {}): CourseBundle {
  return {
    course: { id: 'c1', code: 'CSE220', title: 'T', section: '1', semester: 'Fall 2026', department: 'CSE', facultyName: 'F', archived: false, createdAt: 0, updatedAt: 0 },
    settings: DEFAULT_COURSE_SETTINGS,
    students: [
      { enrollmentId: 'e1', studentId: 's1', studentCode: '1001', name: 'One', email: 'one@example.edu', serial: 1, status: 'active', specialGrade: null, note: 'private note', hasPassword: true, lastLoginAt: null },
      { enrollmentId: 'e2', studentId: 's2', studentCode: '1002', name: 'Two', email: null, serial: 2, status: 'withdrawn', specialGrade: null, note: null, hasPassword: false, lastLoginAt: Date.UTC(2026, 9, 4, 9, 15) },
    ],
    components: [],
    items: [],
    marks: [],
    sessions: [],
    attendance: [],
    adjustments: [],
    integrityCases: [],
    ...overrides,
  };
}

describe('enrollmentsWithData', () => {
  it('is empty without marks, attendance, adjustments or cases', () => {
    expect(enrollmentsWithData(bundle()).size).toBe(0);
  });

  it('collects every kind of record', () => {
    const found = enrollmentsWithData(
      bundle({
        marks: [{ itemId: 'i', enrollmentId: 'e1', score: 1 }],
        attendance: [{ sessionId: 's', enrollmentId: 'e2', statusKey: 'P' }],
      }),
    );
    expect([...found].sort()).toEqual(['e1', 'e2']);
  });
});

describe('buildRosterRows', () => {
  it('hides notes and portal data from view-only users', () => {
    const rows = buildRosterRows(bundle(), { canManage: false, timezone: 'Asia/Dhaka' });
    expect(rows.map((r) => r.note)).toEqual([null, null]);
    expect(rows.map((r) => r.portal)).toEqual([null, null]);
  });

  it('gives managers the note, portal state and formatted last sign in', () => {
    const rows = buildRosterRows(bundle({ marks: [{ itemId: 'i', enrollmentId: 'e1', score: 1 }] }), { canManage: true, timezone: 'Asia/Dhaka' });
    expect(rows[0]).toMatchObject({ note: 'private note', hasData: true, portal: { passwordSet: true, lastSignIn: null } });
    expect(rows[1]?.hasData).toBe(false);
    expect(rows[1]?.portal?.lastSignIn).toBe('04 Oct 2026, 3:15 PM');
  });
});
