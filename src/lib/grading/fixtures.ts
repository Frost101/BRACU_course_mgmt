import type { GAdjustment, GComponent, GEnrollment, GItem, GradingConfig } from './types';

/** Test helpers shared by the grading tests. Only fake data lives here. */

export const GRADING: GradingConfig = {
  scale: [
    { letter: 'A+', min: 97, points: 4.0 },
    { letter: 'A', min: 90, points: 4.0 },
    { letter: 'A-', min: 85, points: 3.7 },
    { letter: 'B+', min: 80, points: 3.3 },
    { letter: 'B', min: 75, points: 3.0 },
    { letter: 'B-', min: 70, points: 2.7 },
    { letter: 'C+', min: 65, points: 2.3 },
    { letter: 'C', min: 60, points: 2.0 },
    { letter: 'C-', min: 57, points: 1.7 },
    { letter: 'D+', min: 55, points: 1.3 },
    { letter: 'D', min: 52, points: 1.0 },
    { letter: 'D-', min: 50, points: 0.7 },
    { letter: 'F', min: 0, points: 0.0 },
  ],
  roundTotal: true,
  noBumpThresholds: [97],
  capTotal: true,
};

export function comp(id: string, overrides: Partial<GComponent> = {}): GComponent {
  return {
    id,
    name: id,
    weight: 10,
    aggregation: 'sum',
    bestN: null,
    capAtWeight: true,
    decimals: null,
    position: 0,
    ...overrides,
  };
}

export function item(id: string, componentId: string, maxMarks: number, overrides: Partial<GItem> = {}): GItem {
  return { id, componentId, name: id, maxMarks, kind: 'regular', published: true, position: 0, ...overrides };
}

export function adj(id: string, points: number, overrides: Partial<GAdjustment> = {}): GAdjustment {
  return { id, enrollmentId: 'e1', componentId: null, points, visibleToStudent: true, ...overrides };
}

export function enrollment(id: string, overrides: Partial<GEnrollment> = {}): GEnrollment {
  return { id, status: 'active', specialGrade: null, ...overrides };
}
