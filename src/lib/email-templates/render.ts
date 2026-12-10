// Client-safe and pure: no env, no db. One render function serves both sending and the editor
// preview, so the preview is exactly what students get.
import { layout, type Block, type EmailContent } from '@/lib/email/templates';
import { fmt, fmtSigned } from '@/lib/format';
import {
  BLOCK_NAMES,
  BUTTON_LABELS,
  DEFAULT_TEMPLATES,
  effectiveTemplate,
  normalizeBody,
  ownLinePlaceholder,
  resolveBranding,
  safetyNetFor,
  type EmailTemplates,
  type TemplateKind,
} from './model';

export type CourseInfo = { code: string; title: string; section: string; semester: string };

type Common = {
  name: string;
  studentCode: string;
  course: CourseInfo;
  /** The course faculty name. */
  facultyName: string;
  link: string;
};

/** A whole component in the marks email: one row per item, then the totals. */
export type MarksBreakdown = {
  items: Array<{ item: string; score: number | null; max: number }>;
  /** Bonus or penalty points inside the total, 0 for none. */
  points: number;
  /** Marks before weighting. Null when the component has no regular items. */
  total: { label: string; score: number; max: number } | null;
  /** The weighted score. Null when it would repeat the total. */
  weighted: { score: number; max: number } | null;
};

export type AttendanceRemark = { percent: number | null; remark: string | null; attended: number | null; held: number | null };

export type StudentEmailData =
  | (Common & { kind: 'credentials'; email: string | null; password: string })
  | (Common & { kind: 'marks'; itemName: string; score: number | null; max: number; breakdown?: MarksBreakdown })
  | (Common & {
      kind: 'report';
      attendance: AttendanceRemark | null;
      marks: Array<{ item: string; score: number | null; max: number }>;
    })
  | (Common & { kind: 'attendance'; percent: number | null; threshold: number; canStillMiss: number | null });

/** "CSE220 section 1": the label every student email uses for the course. */
export function courseLabelOf(course: { code: string; section: string }): string {
  return `${course.code} section ${course.section}`;
}

function markText(score: number | null, max: number): string {
  return score === null ? 'Not entered' : `${fmt(score)} out of ${fmt(max)}`;
}

function outOfText(score: number, max: number): string {
  return `${fmt(score)} out of ${fmt(max)}`;
}

function breakdownBlocks(breakdown: MarksBreakdown): Block[] {
  const blocks: Block[] = [];
  if (breakdown.items.length > 0) {
    blocks.push({ kind: 'table', head: ['Item', 'Mark'], rows: breakdown.items.map((m) => [m.item, markText(m.score, m.max)]) });
  }
  const rows: Array<{ label: string; value: string }> = [];
  if (Math.abs(breakdown.points) >= 0.005) rows.push({ label: breakdown.points > 0 ? 'Bonus' : 'Penalty', value: fmtSigned(breakdown.points) });
  if (breakdown.total) rows.push({ label: breakdown.total.label, value: outOfText(breakdown.total.score, breakdown.total.max) });
  if (breakdown.weighted) rows.push({ label: 'Weighted', value: outOfText(breakdown.weighted.score, breakdown.weighted.max) });
  if (rows.length > 0) blocks.push({ kind: 'lines', rows });
  return blocks;
}

function canMissText(canStillMiss: number | null): string {
  if (canStillMiss === null) return '';
  if (canStillMiss < 0) return 'Even if you attend every remaining class, you may stay below the limit. Please talk to me.';
  return `You can miss ${canStillMiss} more ${canStillMiss === 1 ? 'class' : 'classes'} and still reach it.`;
}

function valuesOf(data: StudentEmailData): Map<string, string> {
  const values = new Map<string, string>([
    ['name', data.name],
    ['first_name', data.name.trim().split(/\s+/)[0] ?? ''],
    ['student_id', data.studentCode],
    ['course', courseLabelOf(data.course)],
    ['course_code', data.course.code],
    ['course_title', data.course.title],
    ['section', data.course.section],
    ['semester', data.course.semester],
    ['teacher', data.facultyName],
    ['link', data.link],
  ]);
  if (data.kind === 'marks') {
    values.set('item', data.itemName);
    values.set('mark', markText(data.score, data.max));
    values.set('max', fmt(data.max));
  }
  if (data.kind === 'attendance') {
    values.set('percent', data.percent === null ? 'below the limit' : `${fmt(data.percent, 1)}%`);
    values.set('threshold', `${fmt(data.threshold)}%`);
    values.set('can_miss', canMissText(data.canStillMiss));
  }
  return values;
}

function detailsOf(data: StudentEmailData): Block[] {
  switch (data.kind) {
    case 'credentials': {
      const rows = [{ label: 'Student ID', value: data.studentCode }];
      if (data.email !== null) rows.push({ label: 'Email', value: data.email });
      return [
        { kind: 'lines', rows },
        { kind: 'code', label: 'Password', value: data.password },
      ];
    }
    case 'marks': {
      if (data.breakdown !== undefined) return breakdownBlocks(data.breakdown);
      const rows = [
        { label: 'Item', value: data.itemName },
        { label: 'Your mark', value: markText(data.score, data.max) },
      ];
      return [{ kind: 'lines', rows }];
    }
    case 'report': {
      const blocks: Block[] = [];
      if (data.attendance !== null) {
        const a = data.attendance;
        const rows = [{ label: 'Attendance', value: a.percent === null ? 'Not available' : `${fmt(a.percent, 1)}%` }];
        if (a.remark) rows.push({ label: 'Remark', value: a.remark });
        if (a.attended !== null && a.held !== null) rows.push({ label: 'Classes', value: `${fmt(a.attended)} of ${fmt(a.held)}` });
        blocks.push({ kind: 'lines', rows });
      }
      if (data.marks.length > 0) {
        blocks.push({ kind: 'table', head: ['Item', 'Mark'], rows: data.marks.map((m) => [m.item, markText(m.score, m.max)]) });
      } else {
        blocks.push({ kind: 'p', text: 'No marks are published yet.' });
      }
      return blocks;
    }
    case 'attendance':
      return [
        {
          kind: 'lines',
          rows: [
            { label: 'Attendance', value: data.percent === null ? 'Not available' : `${fmt(data.percent, 1)}%` },
            { label: 'Required', value: `${fmt(data.threshold)}%` },
          ],
        },
      ];
  }
}

/** Replaces known {placeholders} with plain text. Unknown ones stay as written. Block names become empty. */
function substitute(text: string, values: ReadonlyMap<string, string>): string {
  return text.replace(/\{([A-Za-z0-9_]+)\}/g, (match, key: string) => {
    const value = values.get(key);
    if (value !== undefined) return value;
    return BLOCK_NAMES.has(key) ? '' : match;
  });
}

/**
 * Turns a body into blocks. Blank lines separate paragraphs, single line breaks stay. A line that is
 * only {details} or {button} becomes that block. A line that is empty after substitution is dropped,
 * and so is a paragraph left empty.
 */
function bodyBlocks(body: string, values: ReadonlyMap<string, string>, details: Block[], button: Block): Block[] {
  const blocks: Block[] = [];
  let current: string[] = [];
  const flush = () => {
    const text = current.join('\n').trim();
    if (text !== '') blocks.push({ kind: 'p', text });
    current = [];
  };
  for (const line of normalizeBody(body).split('\n')) {
    if (line.trim() === '') {
      flush();
      continue;
    }
    const own = ownLinePlaceholder(line);
    if (own === 'details') {
      flush();
      blocks.push(...details);
    } else if (own === 'button') {
      flush();
      blocks.push(button);
    } else {
      const text = substitute(line, values);
      if (text.trim() !== '') current.push(text);
    }
  }
  flush();
  return blocks;
}

/** Builds one student email. Pass the templates the teacher saved, or {} for the defaults. */
export function renderStudentEmail(data: StudentEmailData, templates: EmailTemplates = {}): EmailContent {
  const kind: TemplateKind = data.kind;
  const template = effectiveTemplate(kind, templates);
  const values = valuesOf(data);
  const details = detailsOf(data);
  const button: Block = { kind: 'button', label: BUTTON_LABELS[kind], href: data.link };

  let subject = substitute(template.subject, values).replace(/[\r\n]+/g, ' ').trim();
  if (subject === '') subject = substitute(DEFAULT_TEMPLATES[kind].subject, values).trim();

  const blocks = bodyBlocks(template.body, values, details, button);
  const net = safetyNetFor(kind, template.body);
  if (net.details) blocks.push(...details);
  if (net.button) blocks.push(button);
  return layout(resolveBranding(templates), subject, blocks);
}
