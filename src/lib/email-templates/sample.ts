// Client-safe. Fake data for the editor preview and the test email. No real student data.
import type { StudentEmailData } from './render';
import type { TemplateKind } from './model';

const COMMON = {
  name: 'Ayesha Rahman',
  studentCode: '24300001',
  course: { code: 'CSE220', title: 'Data Structures', section: '1', semester: 'Spring 2026' },
};

/** Sample data for one kind. `teacher` is the signed-in owner's name. */
export function sampleDataFor(kind: TemplateKind, teacher: string, link: string): StudentEmailData {
  const common = { ...COMMON, facultyName: teacher, link };
  switch (kind) {
    case 'credentials':
      return { ...common, kind, email: 'ayesha@example.test', password: 'kqmtv-48253' };
    case 'marks':
      return {
        ...common,
        kind,
        itemName: 'Midterm',
        score: 25,
        max: 30,
        breakdown: {
          items: [
            { item: 'Q1', score: 10, max: 12 },
            { item: 'Q2', score: 8, max: 10 },
            { item: 'Q3', score: 7, max: 8 },
          ],
          points: 0,
          total: { label: 'Total', score: 25, max: 30 },
          weighted: { score: 20.83, max: 25 },
        },
      };
    case 'report':
      return {
        ...common,
        kind,
        attendance: { percent: 85, remark: 'Good', attended: 12, held: 14 },
        marks: [
          { item: 'Quiz 1', score: 8, max: 10 },
          { item: 'Quiz 2', score: 15, max: 20 },
          { item: 'Midterm', score: null, max: 30 },
        ],
      };
    case 'attendance':
      return { ...common, kind, percent: 65.5, threshold: 70, canStillMiss: 2 };
  }
}
