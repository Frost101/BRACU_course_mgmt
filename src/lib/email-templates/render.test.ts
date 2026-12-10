import { describe, expect, it } from 'vitest';
import { DEFAULT_TEMPLATES, TEMPLATE_KINDS, type EmailTemplates } from './model';
import { renderStudentEmail, type StudentEmailData } from './render';
import { sampleDataFor } from './sample';

const LINK = 'https://portal.example.test/me/c1';
const COURSE = { code: 'CSE220', title: 'Data Structures', section: '1', semester: 'Spring 2026' };
const COMMON = { name: 'Ayesha Rahman', studentCode: '24300001', course: COURSE, facultyName: 'Dr. Example Faculty', link: LINK };

const credentials = (over: Partial<Extract<StudentEmailData, { kind: 'credentials' }>> = {}): StudentEmailData => ({
  ...COMMON,
  kind: 'credentials',
  email: 'ayesha@example.test',
  password: 'kqmtv-48253',
  ...over,
});
const marks = (over: Partial<Extract<StudentEmailData, { kind: 'marks' }>> = {}): StudentEmailData => ({
  ...COMMON,
  kind: 'marks',
  itemName: 'Quiz 1',
  score: 8,
  max: 10,
  ...over,
});
const report = (over: Partial<Extract<StudentEmailData, { kind: 'report' }>> = {}): StudentEmailData => ({
  ...COMMON,
  kind: 'report',
  attendance: { percent: 85, remark: 'Good', attended: 12, held: 14 },
  marks: [
    { item: 'Quiz 1', score: null, max: 20 },
    { item: 'Quiz 2', score: 15, max: 20 },
  ],
  ...over,
});
const attendance = (over: Partial<Extract<StudentEmailData, { kind: 'attendance' }>> = {}): StudentEmailData => ({
  ...COMMON,
  kind: 'attendance',
  percent: 64.5,
  threshold: 70,
  canStillMiss: 2,
  ...over,
});

const custom = (kind: 'credentials' | 'marks' | 'report' | 'attendance', subject: string, body: string): EmailTemplates => ({
  [kind]: { subject, body },
});

describe('default wording', () => {
  it('credentials reads as it did before the editor existed', () => {
    const content = renderStudentEmail(credentials());
    expect(content.subject).toBe('Your CSE220 section 1 portal login');
    expect(content.text).toBe(
      [
        'Hi Ayesha Rahman,',
        'The portal for CSE220 section 1 is ready. You can see your attendance and marks there.',
        `Open the portal: ${LINK}`,
        'Sign in with your email or student ID and this password:',
        'Student ID: 24300001\nEmail: ayesha@example.test',
        'Password: kqmtv-48253',
        'You can change the password after you sign in. Any older password stops working.',
        'Dr. Example Faculty',
        'Sent from Course Portal.\n',
      ].join('\n\n'),
    );
    expect(content.html).toContain(`href="${LINK}"`);
  });

  it('credentials leaves out the email row when the student has none', () => {
    const content = renderStudentEmail(credentials({ email: null }));
    expect(content.text).toContain('Student ID: 24300001');
    expect(content.text).not.toContain('Email:');
  });

  it('marks reads as it did before', () => {
    const content = renderStudentEmail(marks());
    expect(content.subject).toBe('CSE220 section 1: Quiz 1 marks');
    expect(content.text).toBe(
      [
        'Hi Ayesha Rahman,',
        'Your Quiz 1 marks for CSE220 section 1 are in.',
        'Item: Quiz 1\nYour mark: 8 out of 10',
        `See all your marks: ${LINK}`,
        'Dr. Example Faculty',
        'Sent from Course Portal.\n',
      ].join('\n\n'),
    );
  });

  it('marks for a whole component lists the items, then the total and the weighted score', () => {
    const content = renderStudentEmail(
      marks({
        itemName: 'Midterm',
        score: 18,
        max: 30,
        breakdown: {
          items: [
            { item: 'Q1', score: 10, max: 12 },
            { item: 'Q2', score: 8, max: 10 },
            { item: 'Q3', score: null, max: 8 },
          ],
          points: 0,
          total: { label: 'Total', score: 18, max: 30 },
          weighted: { score: 15, max: 25 },
        },
      }),
    );
    expect(content.subject).toBe('CSE220 section 1: Midterm marks');
    expect(content.text).toContain('Your Midterm marks for CSE220 section 1 are in.');
    expect(content.text).toContain('Item | Mark\nQ1 | 10 out of 12\nQ2 | 8 out of 10\nQ3 | Not entered\n\nTotal: 18 out of 30\nWeighted: 15 out of 25');
    expect(content.text).not.toContain('Your mark:');
    expect(content.html).toContain('Weighted');
  });

  it('marks for a component shows bonus points and leaves out a missing weighted line', () => {
    const breakdown = { items: [{ item: 'Quiz 1', score: 15, max: 20 }], points: 0.5, total: { label: 'Total (best 3)', score: 15.5, max: 60 }, weighted: null };
    expect(renderStudentEmail(marks({ breakdown })).text).toContain('Bonus: +0.5\nTotal (best 3): 15.5 out of 60\n\n');
    expect(renderStudentEmail(marks({ breakdown: { ...breakdown, points: -2 } })).text).toContain('Penalty: -2');
    expect(renderStudentEmail(marks({ breakdown })).text).not.toContain('Weighted');
  });

  it('marks never shows the class average, and shows Not entered for a blank mark', () => {
    expect(renderStudentEmail(marks()).text).not.toMatch(/average/i);
    expect(renderStudentEmail(marks()).html).not.toMatch(/average/i);
    const blank = renderStudentEmail(marks({ score: null }));
    expect(blank.text).toContain('Your mark: Not entered');
    expect(blank.html).toContain('Not entered');
  });

  it('report reads as it did before', () => {
    const content = renderStudentEmail(report());
    expect(content.subject).toBe('CSE220 section 1: your report');
    expect(content.text).toBe(
      [
        'Hi Ayesha Rahman,',
        'Here is where you stand in CSE220 section 1.',
        'Attendance: 85%\nRemark: Good\nClasses: 12 of 14',
        'Item | Mark\nQuiz 1 | Not entered\nQuiz 2 | 15 out of 20',
        `Open the portal: ${LINK}`,
        'Dr. Example Faculty',
        'Sent from Course Portal.\n',
      ].join('\n\n'),
    );
  });

  it('report handles missing attendance and no published marks', () => {
    const content = renderStudentEmail(report({ attendance: null, marks: [] }));
    expect(content.text).not.toContain('Attendance:');
    expect(content.text).toContain('No marks are published yet.');
  });

  it('attendance warning reads as it did before', () => {
    const content = renderStudentEmail(attendance());
    expect(content.subject).toBe('CSE220 section 1: attendance warning');
    expect(content.text).toBe(
      [
        'Hi Ayesha Rahman,',
        'Your attendance in CSE220 section 1 is 64.5%. You need at least 70% to sit the final exam.',
        'You can miss 2 more classes and still reach it.',
        `See your attendance: ${LINK}`,
        'Dr. Example Faculty',
        'Sent from Course Portal.\n',
      ].join('\n\n'),
    );
  });

  it('attendance warning words the classes you can miss', () => {
    expect(renderStudentEmail(attendance({ canStillMiss: 1 })).text).toContain('You can miss 1 more class and still reach it.');
    expect(renderStudentEmail(attendance({ canStillMiss: -1 })).text).toContain('Even if you attend every remaining class, you may stay below the limit. Please talk to me.');
    expect(renderStudentEmail(attendance({ canStillMiss: null })).text).not.toContain('You can miss');
    expect(renderStudentEmail(attendance({ percent: null })).text).toContain('is below the limit. You need');
  });

  it('every default has no dash characters and never names an institution', () => {
    const dashes = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`);
    for (const kind of TEMPLATE_KINDS) {
      const t = DEFAULT_TEMPLATES[kind];
      expect(dashes.test(t.subject + t.body)).toBe(false);
    }
    const html = renderStudentEmail(marks()).html;
    expect(html).not.toMatch(/BRAC|University/i);
    expect(html).toContain('<strong style="font-size:15px;">Course Portal</strong>');
  });
});

describe('placeholders', () => {
  it('fills every common placeholder in subject and body', () => {
    const t = custom(
      'marks',
      '{course_code}/{section}: {item}',
      '{name}|{first_name}|{student_id}|{course}|{course_code}|{course_title}|{section}|{semester}|{teacher}|{link}',
    );
    const content = renderStudentEmail(marks(), t);
    expect(content.subject).toBe('CSE220/1: Quiz 1');
    expect(content.text).toContain(
      `Ayesha Rahman|Ayesha|24300001|CSE220 section 1|CSE220|Data Structures|1|Spring 2026|Dr. Example Faculty|${LINK}`,
    );
  });

  it('fills the marks placeholders', () => {
    const t = custom('marks', 'x', '{item}: {mark} (max {max})');
    expect(renderStudentEmail(marks(), t).text).toContain('Quiz 1: 8 out of 10 (max 10)');
    expect(renderStudentEmail(marks({ score: null }), t).text).toContain('Quiz 1: Not entered (max 10)');
  });

  it('fills the attendance placeholders', () => {
    const t = custom('attendance', 'x', '{percent} of {threshold}. {can_miss}');
    expect(renderStudentEmail(attendance(), t).text).toContain('64.5% of 70%. You can miss 2 more classes and still reach it.');
  });

  it('leaves unknown names as written and substitutes once', () => {
    const t = custom('marks', 'x', 'See {foo} and {name}');
    expect(renderStudentEmail(marks({ itemName: '{name}' }), t).text).toContain('See {foo} and Ayesha Rahman');
    const t2 = custom('marks', 'x', 'Item: {item}');
    expect(renderStudentEmail(marks({ itemName: '{name}' }), t2).text).toContain('Item: {name}');
  });

  it('does not treat object prototype names as placeholders', () => {
    const t = custom('marks', 'x', 'A {constructor} {toString}');
    expect(renderStudentEmail(marks(), t).text).toContain('A {constructor} {toString}');
  });

  it('escapes placeholder values in the HTML and keeps them readable in the text', () => {
    const evil = `<script>alert("x")</script> & 'q'`;
    const t = custom('marks', '{name}', 'Hello {name}, {item} {teacher}');
    const content = renderStudentEmail(marks({ name: evil, itemName: evil, facultyName: evil }), t);
    expect(content.html).not.toContain('<script');
    expect(content.html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;q&#39;');
    expect(content.text).toContain('alert("x")');
    expect(content.subject).toBe(evil);
  });

  it('removes line breaks from the subject', () => {
    const t = custom('marks', 'Marks: {item}', 'Hello');
    const content = renderStudentEmail(marks({ itemName: 'Q1\r\nBcc: x@example.test' }), t);
    expect(content.subject).toBe('Marks: Q1 Bcc: x@example.test');
    expect(content.subject).not.toMatch(/[\r\n]/);
  });

  it('falls back to the default subject when the subject comes out empty', () => {
    const content = renderStudentEmail(marks(), custom('marks', '{details}', 'Hello'));
    expect(content.subject).toBe('CSE220 section 1: Quiz 1 marks');
  });
});

describe('body layout', () => {
  it('splits paragraphs on blank lines and keeps single line breaks', () => {
    const content = renderStudentEmail(marks(), custom('marks', 's', 'Line one\nLine two\n\n\n\nSecond paragraph\n{details}\n{button}'));
    const paragraphs = content.html.match(/<p style="margin:0 0 16px;font-size:16px;[^>]*>[^<]*(?:<br>[^<]*)*<\/p>/g) ?? [];
    expect(paragraphs.some((p) => p.includes('Line one<br>Line two'))).toBe(true);
    expect(paragraphs.some((p) => p.includes('Second paragraph'))).toBe(true);
    expect(content.text.startsWith('Line one\nLine two\n\nSecond paragraph\n\nItem: Quiz 1')).toBe(true);
  });

  it('drops a paragraph that is empty after substitution, and a line that only held an empty placeholder', () => {
    const t = custom('attendance', 's', 'Hi {name}\n\n{can_miss}\n\nMiss more: {can_miss}\n{can_miss}\nDone\n{button}');
    const content = renderStudentEmail(attendance({ canStillMiss: null }), t);
    expect(content.text.startsWith('Hi Ayesha Rahman\n\nMiss more: \nDone\n\n')).toBe(true);
    const empty = renderStudentEmail(attendance({ canStillMiss: null }));
    expect(empty.text).not.toMatch(/\n\n\n/);
  });

  it('places {details} and {button} where the line is, with no extra copy of either', () => {
    const t = custom('credentials', 's', '{button}\n\nSign in below.\n\n{details}\n\nBye {first_name}');
    const content = renderStudentEmail(credentials(), t);
    const lines = content.text.split('\n\n');
    expect(lines[0]).toBe(`Open the portal: ${LINK}`);
    expect(content.text.match(/Password: kqmtv-48253/g)).toHaveLength(1);
    expect(content.text.match(/Open the portal:/g)).toHaveLength(1);
    expect(content.text.indexOf('Password:')).toBeLessThan(content.text.indexOf('Bye Ayesha'));
  });

  it('renders attendance details with the attendance and required percent', () => {
    const t = custom('attendance', 's', 'Hello\n\n{details}\n\n{button}');
    expect(renderStudentEmail(attendance(), t).text).toContain('Attendance: 64.5%\nRequired: 70%');
    expect(renderStudentEmail(attendance({ percent: null }), t).text).toContain('Attendance: Not available');
  });

  it('adds the details block at the end when a body leaves it out (credentials, marks, report)', () => {
    const body = 'Hello {name}\n\n{button}';
    const c = renderStudentEmail(credentials(), custom('credentials', 's', body));
    expect(c.text).toContain('Password: kqmtv-48253');
    expect(c.text.trim().split('\n\n').slice(-2, -1)[0]).toBe('Password: kqmtv-48253');
    expect(renderStudentEmail(marks(), custom('marks', 's', body)).text).toContain('Your mark: 8 out of 10');
    expect(renderStudentEmail(report(), custom('report', 's', body)).text).toContain('Quiz 2 | 15 out of 20');
  });

  it('does not add details to the attendance warning', () => {
    const content = renderStudentEmail(attendance(), custom('attendance', 's', 'Hello {name}\n\n{button}'));
    expect(content.text).not.toContain('Required:');
  });

  it('adds the button at the end when the body has neither {button} nor {link}', () => {
    const content = renderStudentEmail(marks(), custom('marks', 's', 'Hello\n\n{details}'));
    expect(content.text).toContain(`See all your marks: ${LINK}`);
    expect(content.html).toContain(`href="${LINK}"`);
  });

  it('adds no button when the body uses {link}', () => {
    const content = renderStudentEmail(marks(), custom('marks', 's', `Go to {link}\n\n{details}`));
    expect(content.text).toContain(`Go to ${LINK}`);
    expect(content.text).not.toContain('See all your marks');
    expect(content.html).not.toContain('<a href');
  });

  it('adds no button when the body has {button}', () => {
    const content = renderStudentEmail(marks(), custom('marks', 's', '{details}\n\n{button}'));
    expect(content.text.match(/See all your marks/g)).toHaveLength(1);
  });
});

describe('branding', () => {
  it('uses the saved banner and footer', () => {
    const content = renderStudentEmail(marks(), { header: 'My class', footer: 'Please do not reply.' });
    expect(content.html).toContain('<strong style="font-size:15px;">My class</strong>');
    expect(content.html).toContain('Please do not reply.');
    expect(content.text.endsWith('Please do not reply.\n')).toBe(true);
  });

  it('escapes the banner and footer', () => {
    const content = renderStudentEmail(marks(), { header: '<b>x</b>', footer: '<i>y</i>' });
    expect(content.html).not.toContain('<b>x</b>');
    expect(content.html).toContain('&lt;b&gt;x&lt;/b&gt;');
  });

  it('does not treat braces in the banner as placeholders', () => {
    const content = renderStudentEmail(marks(), { header: '{name} class', footer: '{teacher}' });
    expect(content.html).toContain('{name} class');
    expect(content.text).toContain('{teacher}');
  });
});

describe('sample data', () => {
  it('renders every kind with the defaults and uses the signed-in name as teacher', () => {
    for (const kind of TEMPLATE_KINDS) {
      const content = renderStudentEmail(sampleDataFor(kind, 'Owner Name', 'https://portal.example.test/'));
      expect(content.html).toContain('Owner Name');
      expect(content.subject).not.toMatch(/[{}]/);
      expect(content.text).not.toMatch(/\{[a-z_]+\}/);
    }
  });
});
