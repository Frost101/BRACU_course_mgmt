import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FOOTER,
  DEFAULT_HEADER,
  DEFAULT_TEMPLATES,
  brandingInputSchema,
  isBrandingCustom,
  isCustom,
  parseEmailTemplates,
  placeholdersFor,
  resolveBranding,
  safetyNetFor,
  templateInputSchema,
  testInputSchema,
  TEMPLATE_KINDS,
  validateTemplateText,
  withBranding,
  withTemplate,
  withoutTemplate,
} from './model';

describe('defaults', () => {
  it('use the new banner and footer', () => {
    expect(DEFAULT_HEADER).toBe('Course Portal');
    expect(DEFAULT_FOOTER).toBe('Sent from Course Portal.');
  });

  it('are valid templates that use only their own placeholders', () => {
    for (const kind of TEMPLATE_KINDS) {
      expect(validateTemplateText(kind, DEFAULT_TEMPLATES[kind]), kind).toEqual({});
      expect(safetyNetFor(kind, DEFAULT_TEMPLATES[kind].body), kind).toEqual({ details: false, button: false });
    }
  });

  it('list inline placeholders before the two block placeholders', () => {
    const names = placeholdersFor('marks').map((p) => p.name);
    expect(names).toEqual(expect.arrayContaining(['name', 'first_name', 'student_id', 'course', 'course_code', 'course_title', 'section', 'semester', 'teacher', 'link', 'item', 'mark', 'max', 'average', 'details', 'button']));
    expect(names.slice(-2)).toEqual(['details', 'button']);
    expect(placeholdersFor('attendance').map((p) => p.name)).toEqual(expect.arrayContaining(['percent', 'threshold', 'can_miss']));
    expect(placeholdersFor('credentials').map((p) => p.name)).not.toContain('item');
  });
});

describe('validateTemplateText', () => {
  const ok = { subject: 'Hello {name}', body: 'Hi {name}\n\n{details}' };

  it('accepts a valid template', () => {
    expect(validateTemplateText('credentials', ok)).toEqual({});
  });

  it('rejects an unknown placeholder in the body and the subject', () => {
    expect(validateTemplateText('credentials', { ...ok, body: 'Hi {foo}' }).body).toBe('Unknown placeholder: {foo}.');
    expect(validateTemplateText('credentials', { ...ok, subject: 'Hi {bar}' }).subject).toBe('Unknown placeholder: {bar}.');
  });

  it('rejects a placeholder that belongs to another kind', () => {
    expect(validateTemplateText('credentials', { ...ok, body: 'Item {item}' }).body).toBe('Unknown placeholder: {item}.');
    expect(validateTemplateText('marks', { subject: 's', body: '{percent}' }).body).toBe('Unknown placeholder: {percent}.');
  });

  it('is case sensitive', () => {
    expect(validateTemplateText('marks', { subject: 's', body: '{Name}' }).body).toBe('Unknown placeholder: {Name}.');
  });

  it('lists several unknown placeholders', () => {
    expect(validateTemplateText('marks', { subject: 's', body: '{a} {b} {a}' }).body).toBe('Unknown placeholders: {a}, {b}.');
  });

  it('ignores braces that are not placeholders', () => {
    expect(validateTemplateText('marks', { subject: 's', body: 'Use { and } or {two words}' })).toEqual({});
  });

  it('needs {details} and {button} on a line of their own, and not in the subject', () => {
    expect(validateTemplateText('marks', { subject: 's', body: 'See {details} here' }).body).toBe('{details} must be on a line of its own.');
    expect(validateTemplateText('marks', { subject: 's', body: 'Go {button}' }).body).toBe('{button} must be on a line of its own.');
    expect(validateTemplateText('marks', { subject: 's', body: '  {details}  ' })).toEqual({});
    expect(validateTemplateText('marks', { subject: '{details}', body: 'b' }).subject).toBe('{details} works in the message only.');
  });

  it('enforces the subject and body limits', () => {
    expect(validateTemplateText('marks', { subject: 'a'.repeat(200), body: 'b'.repeat(5000) })).toEqual({});
    expect(validateTemplateText('marks', { subject: 'a'.repeat(201), body: 'b' }).subject).toBe('Use at most 200 characters.');
    expect(validateTemplateText('marks', { subject: 'a', body: 'b'.repeat(5001) }).body).toBe('Use at most 5000 characters.');
  });

  it('rejects empty text and a subject with line breaks', () => {
    expect(validateTemplateText('marks', { subject: '  ', body: ' ' })).toEqual({ subject: 'Enter a subject.', body: 'Write a message.' });
    expect(validateTemplateText('marks', { subject: 'a\nb', body: 'b' }).subject).toBe('Keep the subject on one line.');
  });
});

describe('safetyNetFor', () => {
  it('flags a missing details block for credentials, marks and report only', () => {
    expect(safetyNetFor('credentials', 'Hello\n\n{button}')).toEqual({ details: true, button: false });
    expect(safetyNetFor('marks', 'Hello\n\n{button}').details).toBe(true);
    expect(safetyNetFor('report', 'Hello\n\n{button}').details).toBe(true);
    expect(safetyNetFor('attendance', 'Hello\n\n{button}').details).toBe(false);
  });

  it('flags a missing button unless the body has {button} or {link}', () => {
    expect(safetyNetFor('marks', '{details}').button).toBe(true);
    expect(safetyNetFor('marks', '{details}\n\n{button}').button).toBe(false);
    expect(safetyNetFor('marks', '{details}\n\nGo to {link}').button).toBe(false);
  });
});

describe('input schemas', () => {
  it('trims, normalizes line endings and accepts a valid template', () => {
    const parsed = templateInputSchema.safeParse({ kind: 'marks', subject: ' Marks ', body: ' Hi\r\n\r\n{details} ' });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data).toEqual({ kind: 'marks', subject: 'Marks', body: 'Hi\n\n{details}' });
  });

  it('reports problems on subject and body', () => {
    const parsed = templateInputSchema.safeParse({ kind: 'marks', subject: 'Hi {foo}', body: '{bar}' });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues.map((i) => [i.path.join('.'), i.message])).toEqual([
        ['subject', 'Unknown placeholder: {foo}.'],
        ['body', 'Unknown placeholder: {bar}.'],
      ]);
    }
  });

  it('rejects an unknown kind and wrong types', () => {
    expect(templateInputSchema.safeParse({ kind: 'reset', subject: 's', body: 'b' }).success).toBe(false);
    expect(templateInputSchema.safeParse({ kind: 'marks', subject: 1, body: 'b' }).success).toBe(false);
    expect(templateInputSchema.safeParse(null).success).toBe(false);
  });

  it('checks banner and footer length and line breaks, and allows empty', () => {
    expect(brandingInputSchema.safeParse({ header: '', footer: '' }).success).toBe(true);
    expect(brandingInputSchema.safeParse({ header: 'a'.repeat(80), footer: 'b'.repeat(300) }).success).toBe(true);
    expect(brandingInputSchema.safeParse({ header: 'a'.repeat(81), footer: '' }).success).toBe(false);
    expect(brandingInputSchema.safeParse({ header: '', footer: 'b'.repeat(301) }).success).toBe(false);
    expect(brandingInputSchema.safeParse({ header: 'a\nb', footer: '' }).success).toBe(false);
  });

  it('the test schema checks the draft and the branding', () => {
    expect(testInputSchema.safeParse({ kind: 'marks', subject: 's', body: 'b {x}', header: '', footer: '' }).success).toBe(false);
    expect(testInputSchema.safeParse({ kind: 'marks', subject: 's', body: 'b', header: 'h', footer: 'f' }).success).toBe(true);
  });
});

describe('parseEmailTemplates', () => {
  it('keeps valid parts', () => {
    const stored = {
      header: 'My class',
      footer: 'Bye.',
      marks: { subject: 'Marks {item}', body: 'Hi {name}\n\n{details}' },
    };
    expect(parseEmailTemplates(stored)).toEqual(stored);
  });

  it('gives the defaults for anything that is not an object', () => {
    for (const bad of [null, undefined, 'x', 5, true, [], [1, 2]]) expect(parseEmailTemplates(bad)).toEqual({});
  });

  it('drops invalid parts and keeps the rest', () => {
    const parsed = parseEmailTemplates({
      header: 'a'.repeat(81),
      footer: 42,
      credentials: { subject: 'Hi {nope}', body: 'b' },
      marks: { subject: 'ok', body: 'fine {name}' },
      report: { subject: 'only subject' },
      attendance: 'text',
    });
    expect(parsed).toEqual({ marks: { subject: 'ok', body: 'fine {name}' } });
  });

  it('ignores unknown keys and treats empty branding as the default', () => {
    expect(parseEmailTemplates({ other: 1, header: '', footer: '   ' })).toEqual({});
  });
});

describe('helpers', () => {
  it('resolves branding with defaults', () => {
    expect(resolveBranding({})).toEqual({ header: DEFAULT_HEADER, footer: DEFAULT_FOOTER });
    expect(resolveBranding({ header: 'H' })).toEqual({ header: 'H', footer: DEFAULT_FOOTER });
  });

  it('stores only what differs from the defaults', () => {
    const base = DEFAULT_TEMPLATES.marks;
    expect(withTemplate({}, 'marks', base)).toEqual({});
    const changed = withTemplate({}, 'marks', { subject: 'x', body: base.body });
    expect(changed).toEqual({ marks: { subject: 'x', body: base.body } });
    expect(isCustom('marks', changed)).toBe(true);
    expect(withoutTemplate(changed, 'marks')).toEqual({});
    expect(isCustom('marks', { marks: base })).toBe(false);
    expect(withBranding({}, '', '')).toEqual({});
    expect(withBranding({}, DEFAULT_HEADER, 'Mine')).toEqual({ footer: 'Mine' });
    expect(isBrandingCustom({ footer: 'Mine' })).toBe(true);
    expect(isBrandingCustom({ header: DEFAULT_HEADER })).toBe(false);
  });
});
