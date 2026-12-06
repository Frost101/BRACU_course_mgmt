import { describe, expect, it } from 'vitest';
import { buildAdjustmentRows, buildStudentBonusRows } from './rows';

const quiz = { id: 'q', name: 'Quiz', weight: 15, aggregation: 'sum' as const, bestN: null, capAtWeight: true, decimals: null, position: 0 };
const items = [{ id: 'i1', componentId: 'q', name: 'Quiz 1', maxMarks: 10, kind: 'regular' as const, published: true, position: 0 }];
const students = [
  { enrollmentId: 'e1', studentCode: '21301001', name: 'Test One', status: 'active' as const },
  { enrollmentId: 'e2', studentCode: '21301002', name: 'Test Two', status: 'withdrawn' as const },
];

describe('buildAdjustmentRows', () => {
  it('shows the applied change when weighting or the cap makes it differ from the points', () => {
    const rows = buildAdjustmentRows({
      students,
      components: [quiz],
      items,
      marks: [
        { itemId: 'i1', enrollmentId: 'e1', score: 9 },
        { itemId: 'i1', enrollmentId: 'e2', score: 5 },
      ],
      adjustments: [
        { id: 'a1', enrollmentId: 'e1', componentId: 'q', points: 3, visibleToStudent: true, reason: 'Bonus', integrityCaseId: null, createdAt: 2000, date: '2026-10-04' },
        { id: 'a2', enrollmentId: 'e2', componentId: 'q', points: 2, visibleToStudent: false, reason: 'Fine', integrityCaseId: null, createdAt: 1000, date: '2026-10-04' },
        { id: 'a3', enrollmentId: 'e1', componentId: null, points: 1, visibleToStudent: true, reason: 'Total', integrityCaseId: 'k1', createdAt: 500, date: '2026-10-05' },
      ],
    });
    // Newest date first, then newest created.
    expect(rows.map((row) => row.id)).toEqual(['a3', 'a1', 'a2']);
    // 9/10 of 15 is 13.5. +3 marks out of 10 would add 4.5, but the cap of 15 leaves 1.5.
    expect(rows[1]).toMatchObject({ applied: 1.5, targetLabel: 'Quiz', withdrawn: false, date: '2026-10-04', dateLabel: '04 Oct' });
    // +2 marks out of 10 on a component worth 15 add 3.
    expect(rows[2]).toMatchObject({ applied: 3, withdrawn: true });
    expect(rows[0]).toMatchObject({ applied: null, targetLabel: 'Course total', caseId: 'k1', dateLabel: '05 Oct' });
  });
});

describe('buildStudentBonusRows', () => {
  it('adds up each student, in ID order, with what the points add after weighting', () => {
    const rows = buildStudentBonusRows({
      students: [...students].reverse(),
      components: [quiz],
      items,
      marks: [{ itemId: 'i1', enrollmentId: 'e1', score: 5 }],
      adjustments: [
        { id: 'a1', enrollmentId: 'e1', componentId: 'q', points: 2, visibleToStudent: true, reason: 'Bonus', integrityCaseId: null, createdAt: 1, date: '2026-10-04' },
        { id: 'a2', enrollmentId: 'e1', componentId: null, points: 1, visibleToStudent: false, reason: 'Total', integrityCaseId: null, createdAt: 2, date: '2026-10-05' },
        { id: 'a3', enrollmentId: 'e2', componentId: null, points: -1, visibleToStudent: true, reason: 'Late', integrityCaseId: null, createdAt: 3, date: '2026-10-05' },
      ],
    });
    expect(rows.map((row) => row.studentCode)).toEqual(['21301001', '21301002']);
    // +2 marks out of 10 on a component worth 15 add 3.
    expect(rows[0]).toMatchObject({ entries: 2, points: 3, effect: 4, breakdown: ['Quiz +2 (+3)', 'Course total +1'] });
    expect(rows[1]).toMatchObject({ entries: 1, points: -1, effect: -1, breakdown: ['Course total -1'] });
  });
});
