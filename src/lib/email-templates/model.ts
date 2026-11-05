// Client-safe and pure: no env, no db. The template language for the four student emails:
// kinds, placeholders, default wording, validation and defensive parsing of the stored JSON.
import { z } from 'zod';

export const TEMPLATE_KINDS = ['credentials', 'marks', 'report', 'attendance'] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];

export const KIND_LABELS: Record<TemplateKind, string> = {
  credentials: 'Portal login',
  marks: 'Marks',
  report: 'Report',
  attendance: 'Attendance warning',
};

export const KIND_DESCRIPTIONS: Record<TemplateKind, string> = {
  credentials: 'Sent with a new password. Holds the student ID, email and password.',
  marks: 'Sent for one assessment item, with the student mark.',
  report: 'Attendance and every published mark for one student.',
  attendance: 'Sent to students who are below the attendance limit.',
};

export const DEFAULT_HEADER = 'Course Portal';
export const DEFAULT_FOOTER = 'Sent from Course Portal.';

export const LIMITS = { subject: 200, body: 5000, header: 80, footer: 300 } as const;

export type TemplateText = { subject: string; body: string };
export type Branding = { header: string; footer: string };

/** What the teacher changed. Missing parts use the defaults. */
export type EmailTemplates = {
  header?: string;
  footer?: string;
  credentials?: TemplateText;
  marks?: TemplateText;
  report?: TemplateText;
  attendance?: TemplateText;
};

export const DEFAULT_BRANDING: Branding = { header: DEFAULT_HEADER, footer: DEFAULT_FOOTER };

export const DEFAULT_TEMPLATES: Record<TemplateKind, TemplateText> = {
  credentials: {
    subject: 'Your {course} portal login',
    body: [
      'Hi {name},',
      'The portal for {course} is ready. You can see your attendance and marks there.',
      '{button}',
      'Sign in with your email or student ID and this password:',
      '{details}',
      'You can change the password after you sign in. Any older password stops working.',
      '{teacher}',
    ].join('\n\n'),
  },
  marks: {
    subject: '{course}: {item} marks',
    body: ['Hi {name},', 'Your {item} marks for {course} are in.', '{details}', '{button}', '{teacher}'].join('\n\n'),
  },
  report: {
    subject: '{course}: your report',
    body: ['Hi {name},', 'Here is where you stand in {course}.', '{details}', '{button}', '{teacher}'].join('\n\n'),
  },
  attendance: {
    subject: '{course}: attendance warning',
    body: [
      'Hi {name},',
      'Your attendance in {course} is {percent}. You need at least {threshold} to sit the final exam.',
      '{can_miss}',
      '{button}',
      '{teacher}',
    ].join('\n\n'),
  },
};

export const BUTTON_LABELS: Record<TemplateKind, string> = {
  credentials: 'Open the portal',
  marks: 'See all your marks',
  report: 'Open the portal',
  attendance: 'See your attendance',
};

/** Kinds whose details block (logins, marks) is never left out of the email. */
const DETAILS_REQUIRED: ReadonlySet<TemplateKind> = new Set<TemplateKind>(['credentials', 'marks', 'report']);

export type PlaceholderInfo = { name: string; description: string; block: boolean };

const COMMON_PLACEHOLDERS: PlaceholderInfo[] = [
  { name: 'name', description: 'Full name', block: false },
  { name: 'first_name', description: 'First name', block: false },
  { name: 'student_id', description: 'Student ID', block: false },
  { name: 'course', description: 'Course and section, for example CSE220 section 1', block: false },
  { name: 'course_code', description: 'Course code', block: false },
  { name: 'course_title', description: 'Course title', block: false },
  { name: 'section', description: 'Section', block: false },
  { name: 'semester', description: 'Semester', block: false },
  { name: 'teacher', description: 'Course faculty name', block: false },
  { name: 'link', description: 'Portal address', block: false },
];

const KIND_PLACEHOLDERS: Record<TemplateKind, PlaceholderInfo[]> = {
  credentials: [],
  marks: [
    { name: 'item', description: 'Assessment item name', block: false },
    { name: 'mark', description: 'The mark, for example 8 out of 10, or Not entered', block: false },
    { name: 'max', description: 'Maximum marks for the item', block: false },
    { name: 'average', description: 'Class average, empty when it is not shown', block: false },
  ],
  report: [],
  attendance: [
    { name: 'percent', description: 'Attendance percent, for example 65.5%', block: false },
    { name: 'threshold', description: 'Required percent, for example 70%', block: false },
    { name: 'can_miss', description: 'How many more classes the student can miss, empty when unknown', block: false },
  ],
};

const DETAILS_DESCRIPTIONS: Record<TemplateKind, string> = {
  credentials: 'Login block: student ID, email and the password box',
  marks: 'Rows with the item, the mark and the class average',
  report: 'Attendance rows and the table of marks',
  attendance: 'Rows with attendance and the required percent',
};

/** Inline placeholders first, then the two block placeholders. */
export function placeholdersFor(kind: TemplateKind): PlaceholderInfo[] {
  return [
    ...COMMON_PLACEHOLDERS,
    ...KIND_PLACEHOLDERS[kind],
    { name: 'details', description: DETAILS_DESCRIPTIONS[kind], block: true },
    { name: 'button', description: `The portal button, labelled "${BUTTON_LABELS[kind]}"`, block: true },
  ];
}

export const BLOCK_NAMES: ReadonlySet<string> = new Set(['details', 'button']);

function allowedNames(kind: TemplateKind): Set<string> {
  return new Set(placeholdersFor(kind).map((p) => p.name));
}

const TOKEN = /\{([A-Za-z0-9_]+)\}/g;

/** Names of every {placeholder} in the text, in order. */
export function findPlaceholders(text: string): string[] {
  return [...text.matchAll(TOKEN)].flatMap((m) => (m[1] === undefined ? [] : [m[1]]));
}

export type TemplateErrors = { subject?: string; body?: string };

function unknownMessage(names: string[]): string {
  const unique = [...new Set(names)];
  return unique.length === 1 ? `Unknown placeholder: {${unique[0]}}.` : `Unknown placeholders: ${unique.map((n) => `{${n}}`).join(', ')}.`;
}

export function normalizeBody(body: string): string {
  return body.replace(/\r\n?/g, '\n').trim();
}

/** Checks a subject and body for one kind. Returns the first problem per field. */
export function validateTemplateText(kind: TemplateKind, value: TemplateText): TemplateErrors {
  const allowed = allowedNames(kind);
  const errors: TemplateErrors = {};

  const subject = value.subject.trim();
  if (subject === '') errors.subject = 'Enter a subject.';
  else if (/[\r\n]/.test(subject)) errors.subject = 'Keep the subject on one line.';
  else if (subject.length > LIMITS.subject) errors.subject = `Use at most ${LIMITS.subject} characters.`;
  else {
    const names = findPlaceholders(subject);
    const unknown = names.filter((n) => !allowed.has(n));
    const blocks = names.filter((n) => BLOCK_NAMES.has(n));
    if (unknown.length > 0) errors.subject = unknownMessage(unknown);
    else if (blocks.length > 0) errors.subject = `{${blocks[0]}} works in the message only.`;
  }

  const body = normalizeBody(value.body);
  if (body === '') errors.body = 'Write a message.';
  else if (body.length > LIMITS.body) errors.body = `Use at most ${LIMITS.body} characters.`;
  else {
    const unknown = findPlaceholders(body).filter((n) => !allowed.has(n));
    if (unknown.length > 0) errors.body = unknownMessage(unknown);
    else {
      for (const line of body.split('\n')) {
        const blocks = findPlaceholders(line).filter((n) => BLOCK_NAMES.has(n));
        if (blocks.length > 0 && line.trim() !== `{${blocks[0]}}`) {
          errors.body = `{${blocks[0]}} must be on a line of its own.`;
          break;
        }
      }
    }
  }
  return errors;
}

/** The name when the whole line is one placeholder such as `{details}`, otherwise null. */
export function ownLinePlaceholder(line: string): string | null {
  const match = /^\{([A-Za-z0-9_]+)\}$/.exec(line.trim());
  return match?.[1] ?? null;
}

/** What will be added to the end of this body because it lacks a block. */
export function safetyNetFor(kind: TemplateKind, body: string): { details: boolean; button: boolean } {
  const onOwnLine = new Set(normalizeBody(body).split('\n').flatMap((line) => ownLinePlaceholder(line) ?? []));
  return {
    details: DETAILS_REQUIRED.has(kind) && !onOwnLine.has('details'),
    button: !onOwnLine.has('button') && !findPlaceholders(body).includes('link'),
  };
}

const oneLine = (max: number) =>
  z
    .string()
    .transform((v) => v.trim())
    .pipe(
      z
        .string()
        .max(max, `Use at most ${max} characters.`)
        .refine((v) => !/[\r\n]/.test(v), 'Keep this on one line.'),
    );

export const kindSchema = z.enum(TEMPLATE_KINDS);

const RAW_LIMIT = 20_000;

const templateFields = {
  kind: kindSchema,
  subject: z.string().max(RAW_LIMIT, 'This is too long.'),
  body: z.string().max(RAW_LIMIT, 'This is too long.'),
};

function normalizeFields<T extends { subject: string; body: string }>(value: T): T {
  return { ...value, subject: value.subject.trim(), body: normalizeBody(value.body) };
}

function templateIssues(value: { kind: TemplateKind; subject: string; body: string }) {
  const errors = validateTemplateText(value.kind, value);
  return [
    ...(errors.subject === undefined ? [] : [{ path: 'subject' as const, message: errors.subject }]),
    ...(errors.body === undefined ? [] : [{ path: 'body' as const, message: errors.body }]),
  ];
}

/** Fields of one editable email. Problems are reported on `subject` or `body`. */
export const templateInputSchema = z
  .object(templateFields)
  .transform(normalizeFields)
  .superRefine((value, ctx) => {
    for (const issue of templateIssues(value)) ctx.addIssue({ code: 'custom', path: [issue.path], message: issue.message });
  });

/** Banner and footer. An empty value means the default. */
export const brandingInputSchema = z.object({
  header: oneLine(LIMITS.header),
  footer: oneLine(LIMITS.footer),
});

/** A draft of one email with the draft banner and footer, for the test send. */
export const testInputSchema = z
  .object({
    ...templateFields,
    header: oneLine(LIMITS.header),
    footer: oneLine(LIMITS.footer),
  })
  .transform(normalizeFields)
  .superRefine((value, ctx) => {
    for (const issue of templateIssues(value)) ctx.addIssue({ code: 'custom', path: [issue.path], message: issue.message });
  });

export const resetInputSchema = z.object({ kind: kindSchema });

const storedText = z
  .object({ subject: z.string(), body: z.string() })
  .transform((v) => ({ subject: v.subject.trim(), body: normalizeBody(v.body) }));

function parseTemplatePart(kind: TemplateKind, raw: unknown): TemplateText | undefined {
  const parsed = storedText.safeParse(raw);
  if (!parsed.success) return undefined;
  return Object.keys(validateTemplateText(kind, parsed.data)).length === 0 ? parsed.data : undefined;
}

function parseBrandingPart(raw: unknown, max: number): string | undefined {
  const parsed = oneLine(max).safeParse(raw);
  return parsed.success && parsed.data !== '' ? parsed.data : undefined;
}

/** Reads the stored JSON. Anything invalid is dropped, so the default wording applies. Never throws. */
export function parseEmailTemplates(raw: unknown): EmailTemplates {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const out: EmailTemplates = {};
  const header = parseBrandingPart(Reflect.get(raw, 'header'), LIMITS.header);
  if (header !== undefined) out.header = header;
  const footer = parseBrandingPart(Reflect.get(raw, 'footer'), LIMITS.footer);
  if (footer !== undefined) out.footer = footer;
  for (const kind of TEMPLATE_KINDS) {
    const part = parseTemplatePart(kind, Reflect.get(raw, kind));
    if (part !== undefined) out[kind] = part;
  }
  return out;
}

export function effectiveTemplate(kind: TemplateKind, templates: EmailTemplates): TemplateText {
  return templates[kind] ?? DEFAULT_TEMPLATES[kind];
}

export function resolveBranding(templates: EmailTemplates): Branding {
  return { header: templates.header ?? DEFAULT_HEADER, footer: templates.footer ?? DEFAULT_FOOTER };
}

/** True when a saved version exists that differs from the default. */
export function isCustom(kind: TemplateKind, templates: EmailTemplates): boolean {
  const saved = templates[kind];
  const base = DEFAULT_TEMPLATES[kind];
  return saved !== undefined && (saved.subject !== base.subject || saved.body !== base.body);
}

export function isBrandingCustom(templates: EmailTemplates): boolean {
  return (
    (templates.header !== undefined && templates.header !== DEFAULT_HEADER) ||
    (templates.footer !== undefined && templates.footer !== DEFAULT_FOOTER)
  );
}

/** The templates with one email set. A version equal to the default is removed, so only changes are stored. */
export function withTemplate(templates: EmailTemplates, kind: TemplateKind, text: TemplateText): EmailTemplates {
  const next: EmailTemplates = { ...templates };
  const base = DEFAULT_TEMPLATES[kind];
  if (text.subject === base.subject && text.body === base.body) delete next[kind];
  else next[kind] = { subject: text.subject, body: text.body };
  return next;
}

export function withoutTemplate(templates: EmailTemplates, kind: TemplateKind): EmailTemplates {
  const next: EmailTemplates = { ...templates };
  delete next[kind];
  return next;
}

/** The templates with banner and footer set. Empty text or the default text is not stored. */
export function withBranding(templates: EmailTemplates, header: string, footer: string): EmailTemplates {
  const next: EmailTemplates = { ...templates };
  delete next.header;
  delete next.footer;
  const h = header.trim();
  const f = footer.trim();
  if (h !== '' && h !== DEFAULT_HEADER) next.header = h;
  if (f !== '' && f !== DEFAULT_FOOTER) next.footer = f;
  return next;
}
