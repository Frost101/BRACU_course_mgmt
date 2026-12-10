import { describe, expect, it } from 'vitest';
import type { RequiredForGrade } from '@/lib/grading';
import type { StudentPredictor, StudentView } from '@/server/queries/student-view';
import {
  belowThresholdText,
  bubbleFor,
  canStillMissText,
  dayLabel,
  firstName,
  homeSubtitle,
  predictorComponentIds,
  remainingMarks,
  ruleText,
  whatYouNeed,
} from './helpers';

type Status = NonNullable<StudentView['attendance']>['statuses'][number];
const STATUSES: Status[] = [
  { key: 'P', code: '1', label: 'Present', color: '#2E8B57', credit: 1, excludeFromTotal: false },
  { key: 'A', code: '0', label: 'Absent', color: '#1F2937', credit: 0, excludeFromTotal: false },
];

describe('bubbleFor', () => {
  it('fills a marked session with the status color', () => {
    const bubble = bubbleFor({ date: '2026-09-13', label: 'Lec-3', held: true, statusKey: 'P' }, STATUSES);
    expect(bubble).toEqual({ kind: 'marked', color: '#2E8B57', title: 'Lec-3, Sun 13 Sep: Present' });
  });

  it('outlines a held session without a record as absent', () => {
    const bubble = bubbleFor({ date: '2026-09-14', label: 'Lec-4', held: true, statusKey: null }, STATUSES);
    expect(bubble.kind).toBe('unmarked');
    expect(bubble.color).toBeNull();
    expect(bubble.title).toBe('Lec-4, Mon 14 Sep: Not marked (counts as absent)');
  });

  it('shows a session that has not happened as upcoming', () => {
    const bubble = bubbleFor({ date: '2026-09-20', label: 'Lec-5', held: false, statusKey: null }, STATUSES);
    expect(bubble.kind).toBe('upcoming');
    expect(bubble.title).toBe('Lec-5, Sun 20 Sep: Upcoming');
  });

  it('falls back to the key for an unknown status', () => {
    const bubble = bubbleFor({ date: '2026-09-13', label: 'Lec-3', held: true, statusKey: 'Z' }, STATUSES);
    expect(bubble).toMatchObject({ kind: 'marked', color: null });
    expect(bubble.title).toContain(': Z');
  });
});

describe('dayLabel', () => {
  it('formats weekday, day and month', () => {
    expect(dayLabel('2026-09-13')).toBe('Sun 13 Sep');
  });
  it('returns malformed input unchanged', () => {
    expect(dayLabel('soon')).toBe('soon');
  });
});

describe('canStillMissText', () => {
  it('omits the line without a planned total', () => {
    expect(canStillMissText(null, 70)).toBeNull();
  });
  it('says how many classes can be missed', () => {
    expect(canStillMissText(3, 70)).toBe('You can miss 3 more classes and stay at 70%.');
    expect(canStillMissText(1, 70)).toBe('You can miss 1 more class and stay at 70%.');
  });
  it('asks for full attendance at zero', () => {
    expect(canStillMissText(0, 70)).toBe('Attend every remaining class to stay at 70%.');
  });
  it('says the threshold is out of reach below zero', () => {
    expect(canStillMissText(-1, 70)).toBe('You can no longer reach 70% this semester.');
  });
});

describe('belowThresholdText', () => {
  it('uses the threshold', () => {
    expect(belowThresholdText(70)).toBe('You are below 70%. You need at least 70% to sit the final exam.');
  });
});

type ViewComponent = StudentView['components'][number];
function component(partial: Partial<ViewComponent>): ViewComponent {
  return { id: 'c1', name: 'Quiz', weight: 15, aggregation: 'sum', bestN: null, score: 0, possibleSoFar: 0, raw: null, items: [], ...partial };
}
function regular(id: string): ViewComponent['items'][number] {
  return { id, name: id, maxMarks: 10, kind: 'regular', score: 5, counted: true, classAverage: null };
}

describe('ruleText', () => {
  it('describes best N with the item count', () => {
    const c = component({ aggregation: 'best_n', bestN: 3, items: [regular('a'), regular('b'), regular('c'), regular('d')] });
    expect(ruleText(c)).toBe('Best 3 of 4 count');
  });
  it('drops "of" until there are more items than N', () => {
    const c = component({ aggregation: 'best_n', bestN: 3, items: [regular('a'), regular('b')] });
    expect(ruleText(c)).toBe('Best 3 count');
  });
  it('describes average and returns null for sum', () => {
    expect(ruleText(component({ aggregation: 'average' }))).toBe('Average of all items');
    expect(ruleText(component({}))).toBeNull();
  });
});

describe('predictorComponentIds', () => {
  it('picks components with unpublished work or no regular items', () => {
    const predictor = {
      components: [{ id: 'quiz' }, { id: 'mid' }, { id: 'final' }],
      items: [
        { id: 'q1', componentId: 'quiz', kind: 'regular', published: true },
        { id: 'hidden-1', componentId: 'quiz', kind: 'regular', published: false },
        { id: 'm1', componentId: 'mid', kind: 'regular', published: true },
      ],
    } as unknown as StudentPredictor;
    expect(predictorComponentIds(predictor)).toEqual(['quiz', 'final']);
  });
});

describe('whatYouNeed', () => {
  const required: RequiredForGrade[] = [
    { letter: 'A+', min: 97, status: 'unreachable', neededPercent: null },
    { letter: 'A', min: 90, status: 'unreachable', neededPercent: null },
    { letter: 'A-', min: 85, status: 'reachable', neededPercent: 92.5 },
    { letter: 'B+', min: 80, status: 'reachable', neededPercent: 71 },
    { letter: 'B', min: 75, status: 'reachable', neededPercent: 55.5 },
    { letter: 'C', min: 60, status: 'secured', neededPercent: null },
    { letter: 'F', min: 0, status: 'secured', neededPercent: null },
  ];

  it('lists reachable letters above the prediction, nearest first, then the next one out of reach', () => {
    const result = whatYouNeed(required, 77);
    expect(result.secured).toBe('C');
    expect(result.rows.map((r) => [r.letter, r.status])).toEqual([
      ['B+', 'reachable'],
      ['A-', 'reachable'],
      ['A', 'unreachable'],
    ]);
    expect(result.rows[0]?.neededPercent).toBe(71);
  });

  it('shows only the next letter out of reach when nothing above is reachable', () => {
    const result = whatYouNeed(required, 86);
    expect(result.rows.map((r) => r.letter)).toEqual(['A']);
  });

  it('has no rows when every letter is at or below the prediction', () => {
    const result = whatYouNeed([{ letter: 'F', min: 0, status: 'secured', neededPercent: null }], 50);
    expect(result).toEqual({ secured: 'F', rows: [] });
  });
});

describe('small helpers', () => {
  it('computes remaining marks', () => {
    expect(remainingMarks({ weight: 25, possibleSoFar: 10 })).toBe(15);
    expect(remainingMarks({ weight: 25, possibleSoFar: 25 })).toBe(0);
  });
  it('finds a first name', () => {
    expect(firstName('Maya Sentinel')).toBe('Maya');
    expect(firstName('  ')).toBe('there');
  });
});

describe('homeSubtitle', () => {
  it('names the teacher when all courses share one', () => {
    expect(homeSubtitle(1, ['Dr Example Teacher'])).toBe('You are in 1 course right now, taught by Dr Example Teacher.');
    expect(homeSubtitle(2, ['Dr Example Teacher', ' Dr Example Teacher '])).toBe('You are in 2 courses right now, taught by Dr Example Teacher.');
  });
  it('keeps the plain sentence for several teachers or no name', () => {
    expect(homeSubtitle(2, ['Dr A', 'Dr B'])).toBe('You are in 2 courses right now.');
    expect(homeSubtitle(1, [''])).toBe('You are in 1 course right now.');
    expect(homeSubtitle(2, ['Dr A', ''])).toBe('You are in 2 courses right now.');
  });
  it('has a fallback with no courses', () => {
    expect(homeSubtitle(0, [])).toBe('Your marks and attendance will show here.');
  });
});
