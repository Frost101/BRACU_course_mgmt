import { describe, expect, it } from 'vitest';
import {
  attendanceWarning,
  backup,
  credentials,
  emailChanged,
  escapeHtml,
  marks,
  report,
  resetLink,
  staffWelcome,
  test as testEmail,
  type EmailContent,
} from './templates';

const EVIL = `<script>alert("x")</script> & 'q'`;
const ESCAPED_TAG = '&lt;script&gt;';
const INSTITUTION = 'Example <University>';

function allOutputs(): Array<{ name: string; content: EmailContent; evil: string[] }> {
  const link = 'https://portal.example.test/reset?token=a&b=1';
  return [
    { name: 'resetLink', content: resetLink({ institutionName: INSTITUTION, name: EVIL, link }), evil: [EVIL] },
    {
      name: 'credentials',
      content: credentials({
        institutionName: INSTITUTION,
        name: EVIL,
        courseLabel: `CSE220 ${EVIL}`,
        facultyName: EVIL,
        link,
        studentCode: EVIL,
        email: EVIL,
        password: EVIL,
      }),
      evil: [EVIL],
    },
    {
      name: 'marks',
      content: marks({ institutionName: INSTITUTION, name: EVIL, courseLabel: EVIL, facultyName: EVIL, itemName: EVIL, score: 7.5, max: 10, classAverage: 6, link }),
      evil: [EVIL],
    },
    {
      name: 'report',
      content: report({
        institutionName: INSTITUTION,
        name: EVIL,
        courseLabel: EVIL,
        facultyName: EVIL,
        attendance: { percent: 82.5, remark: EVIL, attended: 11, held: 14 },
        marks: [{ item: EVIL, score: 5, max: 10 }],
        link,
      }),
      evil: [EVIL],
    },
    {
      name: 'attendanceWarning',
      content: attendanceWarning({ institutionName: INSTITUTION, name: EVIL, courseLabel: EVIL, facultyName: EVIL, percent: 60, threshold: 70, canStillMiss: 1, link }),
      evil: [EVIL],
    },
    { name: 'test', content: testEmail({ institutionName: INSTITUTION, name: EVIL }), evil: [EVIL] },
    {
      name: 'staffWelcome',
      content: staffWelcome({ institutionName: INSTITUTION, name: EVIL, email: EVIL, password: EVIL, link, invitedBy: EVIL }),
      evil: [EVIL],
    },
    { name: 'emailChanged', content: emailChanged({ institutionName: INSTITUTION, name: EVIL, newEmail: EVIL }), evil: [EVIL] },
    { name: 'backup', content: backup({ institutionName: INSTITUTION, date: EVIL, filename: EVIL }), evil: [EVIL] },
  ];
}

describe('escapeHtml', () => {
  it('escapes the five special characters', () => {
    expect(escapeHtml(`<a href="x">Tom & 'Jerry'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;');
    expect(escapeHtml('plain text 123')).toBe('plain text 123');
  });
});

describe('email templates', () => {
  it('never put raw markup from an inserted value into the HTML', () => {
    for (const { name, content } of allOutputs()) {
      expect(content.html, name).not.toContain('<script');
      expect(content.html, name).not.toContain('alert("x")');
      expect(content.html, name).toContain(ESCAPED_TAG);
      expect(content.html, name).not.toContain('Example <University>');
    }
  });

  it('keep inserted values readable in the plain text part', () => {
    for (const { name, content } of allOutputs()) {
      expect(content.text, name).toContain('alert("x")');
      expect(content.text.length, name).toBeGreaterThan(20);
    }
  });

  it('never contain the em dash or en dash characters', () => {
    const dashes = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`);
    for (const { name, content } of allOutputs()) {
      expect(dashes.test(content.subject), `${name} subject`).toBe(false);
      expect(dashes.test(content.html), `${name} html`).toBe(false);
      expect(dashes.test(content.text), `${name} text`).toBe(false);
    }
  });

  it('keep the subject on one line', () => {
    const content = resetLink({ institutionName: 'U', name: 'A', link: 'https://x.example.test/' });
    expect(content.subject).not.toMatch(/[\r\n]/);
    const marksContent = marks({ institutionName: 'U', name: 'A', courseLabel: 'CSE220\r\nBcc: x@example.test', facultyName: 'F', itemName: 'Q1', score: 1, max: 2, link: 'https://x.example.test/' });
    expect(marksContent.subject).not.toMatch(/[\r\n]/);
  });

  it('use a blue header with the institution name, and inline styles only', () => {
    const { html } = testEmail({ institutionName: 'Example University', name: 'Ayesha' });
    expect(html).toContain('#2563C0');
    expect(html).toContain('Example University');
    expect(html).toContain('Course Portal');
    expect(html).toContain('viewport');
    expect(html).not.toContain('<style');
    expect(html).not.toContain('<link');
  });

  it('credentials says the portal is ready, how to sign in, and that the password can be changed', () => {
    const content = credentials({
      institutionName: 'Example University',
      name: 'Ayesha Rahman',
      courseLabel: 'CSE220 section 1',
      facultyName: 'Dr. Example Faculty',
      link: 'https://portal.example.test/',
      studentCode: '24300001',
      email: 'ayesha@example.test',
      password: 'kqmtv-48253',
    });
    expect(content.text).toContain('The portal for CSE220 section 1 is ready');
    expect(content.text).toContain('https://portal.example.test/');
    expect(content.text).toContain('24300001');
    expect(content.text).toContain('ayesha@example.test');
    expect(content.text).toContain('kqmtv-48253');
    expect(content.text).toMatch(/change the password after you sign in/);
    expect(content.text.trim().split('\n').some((line) => line.trim() === 'Dr. Example Faculty')).toBe(true);
    expect(content.html).toContain('href="https://portal.example.test/"');
  });

  it('credentials omits the email row when the student has no email', () => {
    const content = credentials({
      institutionName: 'U',
      name: 'A',
      courseLabel: 'CSE220',
      facultyName: 'F',
      link: 'https://portal.example.test/',
      studentCode: '24300001',
      email: null,
      password: 'kqmtv-48253',
    });
    expect(content.text).not.toContain('Email:');
    expect(content.text).toContain('Student ID: 24300001');
  });

  it('marks shows the mark out of max, the class average only when given, and the link', () => {
    const base = { institutionName: 'U', name: 'A', courseLabel: 'CSE220', facultyName: 'F', itemName: 'Quiz 1', max: 20, link: 'https://portal.example.test/me/c1' };
    const withAverage = marks({ ...base, score: 17.5, classAverage: 12.25 });
    expect(withAverage.text).toContain('17.5 out of 20');
    expect(withAverage.text).toContain('Class average: 12.25 out of 20');
    expect(withAverage.text).toContain('https://portal.example.test/me/c1');
    const without = marks({ ...base, score: 17.5 });
    expect(without.text).not.toContain('Class average');
    const nullAverage = marks({ ...base, score: 17.5, classAverage: null });
    expect(nullAverage.text).not.toContain('Class average');
  });

  it('marks says Not entered for a blank mark', () => {
    const content = marks({ institutionName: 'U', name: 'A', courseLabel: 'CSE220', facultyName: 'F', itemName: 'Quiz 1', score: null, max: 20, link: 'https://portal.example.test/' });
    expect(content.text).toContain('Not entered');
    expect(content.html).toContain('Not entered');
  });

  it('report handles missing attendance and no published marks', () => {
    const empty = report({ institutionName: 'U', name: 'A', courseLabel: 'CSE220', facultyName: 'F', attendance: null, marks: [], link: 'https://portal.example.test/' });
    expect(empty.text).toContain('No marks are published yet.');
    expect(empty.text).not.toContain('Attendance:');
    const full = report({
      institutionName: 'U',
      name: 'A',
      courseLabel: 'CSE220',
      facultyName: 'F',
      attendance: { percent: 85, remark: 'Good', attended: 12, held: 14 },
      marks: [{ item: 'Quiz 1', score: null, max: 20 }, { item: 'Quiz 2', score: 15, max: 20 }],
      link: 'https://portal.example.test/',
    });
    expect(full.text).toContain('Attendance: 85%');
    expect(full.text).toContain('Quiz 1 | Not entered');
    expect(full.text).toContain('Quiz 2 | 15 out of 20');
  });

  it('attendance warning says how many classes can still be missed', () => {
    const base = { institutionName: 'U', name: 'A', courseLabel: 'CSE220', facultyName: 'F', percent: 64.5, threshold: 70, link: 'https://portal.example.test/' };
    expect(attendanceWarning({ ...base, canStillMiss: 1 }).text).toContain('You can miss 1 more class and');
    expect(attendanceWarning({ ...base, canStillMiss: 3 }).text).toContain('You can miss 3 more classes');
    expect(attendanceWarning({ ...base, canStillMiss: -1 }).text).toContain('stay below the limit');
    expect(attendanceWarning({ ...base, canStillMiss: null }).text).not.toContain('You can miss');
  });

  it('only links http and https addresses', () => {
    const content = resetLink({ institutionName: 'U', name: 'A', link: 'javascript:alert(1)' });
    expect(content.html).not.toContain('href="javascript');
  });
});
