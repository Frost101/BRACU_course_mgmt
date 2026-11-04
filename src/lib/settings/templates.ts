import type { CourseSnapshot } from '../snapshot';

type TemplateComponent = CourseSnapshot['components'][number];
type TemplateItem = CourseSnapshot['items'][number];

export type CourseTemplate = {
  id: 'bracu-theory' | 'simple' | 'blank';
  label: string;
  description: string;
  snapshot: Pick<CourseSnapshot, 'components' | 'items'>;
};

type ComponentSpec = Pick<TemplateComponent, 'weight' | 'aggregation' | 'bestN' | 'decimals' | 'capAtWeight'> & {
  key: string;
  name: string;
};

type ItemSpec = { name: string; maxMarks: number; coTag?: string; kind?: 'regular' | 'bonus' };

function component(spec: ComponentSpec, position: number): TemplateComponent {
  return { ...spec, position };
}

function itemsFor(componentKey: string, specs: ItemSpec[]): TemplateItem[] {
  return specs.map((spec, position) => ({
    key: `${componentKey}-${position + 1}`,
    componentKey,
    name: spec.name,
    maxMarks: spec.maxMarks,
    kind: spec.kind ?? 'regular',
    coTag: spec.coTag ?? null,
    date: null,
    published: false,
    position,
  }));
}

const quizzes = (max: number, coTags: boolean): ItemSpec[] =>
  [1, 2, 3, 4].map((n) => ({ name: `Quiz ${n}`, maxMarks: max, ...(coTags ? { coTag: `CO${n}` } : {}) }));

const BRACU_COMPONENTS: TemplateComponent[] = [
  component({ key: 'quiz', name: 'Quiz', weight: 15, aggregation: 'best_n', bestN: 3, decimals: null, capAtWeight: true }, 0),
  component({ key: 'assignment', name: 'Assignment', weight: 5, aggregation: 'sum', bestN: null, decimals: 2, capAtWeight: true }, 1),
  component({ key: 'project', name: 'Project', weight: 15, aggregation: 'sum', bestN: null, decimals: null, capAtWeight: true }, 2),
  component({ key: 'midterm', name: 'Midterm', weight: 25, aggregation: 'sum', bestN: null, decimals: 2, capAtWeight: true }, 3),
  component({ key: 'final', name: 'Final', weight: 40, aggregation: 'sum', bestN: null, decimals: 2, capAtWeight: false }, 4),
];

const BRACU_ITEMS: TemplateItem[] = [
  ...itemsFor('quiz', quizzes(20, true)),
  ...itemsFor('assignment', [
    { name: 'Assignment 1', maxMarks: 10, coTag: 'CO1' },
    { name: 'Assignment 2', maxMarks: 10, coTag: 'CO2' },
  ]),
  ...itemsFor('project', [
    { name: 'SRS & Version Control', maxMarks: 2 },
    { name: 'MVC', maxMarks: 3, coTag: 'CO3' },
    { name: 'Showcase & Viva', maxMarks: 10, coTag: 'CO6' },
  ]),
  ...itemsFor('midterm', [
    { name: 'Q1', maxMarks: 12 },
    { name: 'Q2', maxMarks: 10 },
    { name: 'Q3', maxMarks: 8 },
  ]),
  ...itemsFor('final', [
    { name: 'Q1', maxMarks: 13 },
    { name: 'Q2', maxMarks: 20 },
    { name: 'Q3', maxMarks: 12 },
    { name: 'Grace', maxMarks: 2, kind: 'bonus' },
  ]),
];

const SIMPLE_COMPONENTS: TemplateComponent[] = [
  component({ key: 'quiz', name: 'Quiz', weight: 20, aggregation: 'best_n', bestN: 3, decimals: 2, capAtWeight: true }, 0),
  component({ key: 'midterm', name: 'Midterm', weight: 30, aggregation: 'sum', bestN: null, decimals: 2, capAtWeight: true }, 1),
  component({ key: 'final', name: 'Final', weight: 50, aggregation: 'sum', bestN: null, decimals: 2, capAtWeight: true }, 2),
];

const SIMPLE_ITEMS: TemplateItem[] = [
  ...itemsFor('quiz', quizzes(10, false)),
  ...itemsFor('midterm', [{ name: 'Midterm', maxMarks: 30 }]),
  ...itemsFor('final', [{ name: 'Final', maxMarks: 50 }]),
];

export const COURSE_TEMPLATES: CourseTemplate[] = [
  {
    id: 'bracu-theory',
    label: 'BRAC University theory course',
    description: 'Quiz (best 3 of 4), assignment, project, midterm and final with grace marks.',
    snapshot: { components: BRACU_COMPONENTS, items: BRACU_ITEMS },
  },
  {
    id: 'simple',
    label: 'Simple course',
    description: 'Quiz (best 3 of 4), midterm and final.',
    snapshot: { components: SIMPLE_COMPONENTS, items: SIMPLE_ITEMS },
  },
  {
    id: 'blank',
    label: 'Blank course',
    description: 'No components. Add your own on the assessments page.',
    snapshot: { components: [], items: [] },
  },
];
