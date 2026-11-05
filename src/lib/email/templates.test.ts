import { describe, expect, it } from 'vitest';
import { backup, emailChanged, escapeHtml, resetLink, staffWelcome, test as testEmail, type EmailContent } from './templates';

const EVIL = `<script>alert("x")</script> & 'q'`;
const ESCAPED_TAG = '&lt;script&gt;';
const BRANDING = { header: `Banner <b>${EVIL}`, footer: `Footer <i>${EVIL}` };

function allOutputs(): Array<{ name: string; content: EmailContent }> {
  const link = 'https://portal.example.test/reset?token=a&b=1';
  return [
    { name: 'resetLink', content: resetLink({ branding: BRANDING, name: EVIL, link }) },
    { name: 'test', content: testEmail({ branding: BRANDING, name: EVIL }) },
    { name: 'staffWelcome', content: staffWelcome({ branding: BRANDING, name: EVIL, email: EVIL, password: EVIL, link, invitedBy: EVIL }) },
    { name: 'emailChanged', content: emailChanged({ branding: BRANDING, name: EVIL, newEmail: EVIL }) },
    { name: 'backup', content: backup({ branding: BRANDING, date: EVIL, filename: EVIL }) },
  ];
}

describe('escapeHtml', () => {
  it('escapes the five special characters', () => {
    expect(escapeHtml(`<a href="x">Tom & 'Jerry'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;');
    expect(escapeHtml('plain text 123')).toBe('plain text 123');
  });
});

describe('email templates', () => {
  it('never put raw markup from an inserted value or the branding into the HTML', () => {
    for (const { name, content } of allOutputs()) {
      expect(content.html, name).not.toContain('<script');
      expect(content.html, name).not.toContain('alert("x")');
      expect(content.html, name).not.toContain('<b>Banner');
      expect(content.html, name).not.toContain('<i>Footer');
      expect(content.html, name).toContain(ESCAPED_TAG);
    }
  });

  it('keep inserted values and the footer readable in the plain text part', () => {
    for (const { name, content } of allOutputs()) {
      expect(content.text, name).toContain('alert("x")');
      expect(content.text, name).toContain('Footer <i>');
    }
  });

  it('never contain the em dash or en dash characters', () => {
    const dashes = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`);
    const plain = [
      resetLink({ name: 'A', link: 'https://x.example.test/' }),
      testEmail({ name: 'A' }),
      staffWelcome({ name: 'A', email: 'a@example.test', password: 'p', link: 'https://x.example.test/', invitedBy: 'B' }),
      emailChanged({ name: 'A', newEmail: 'a@example.test' }),
      backup({ date: '2026-01-04', filename: 'f.gz' }),
    ];
    for (const content of plain) {
      expect(dashes.test(content.subject)).toBe(false);
      expect(dashes.test(content.html)).toBe(false);
      expect(dashes.test(content.text)).toBe(false);
    }
  });

  it('keep the subject on one line', () => {
    const content = backup({ date: 'x\r\nBcc: x@example.test', filename: 'f' });
    expect(content.subject).not.toMatch(/[\r\n]/);
  });

  it('use a blue banner and the default footer, with inline styles only', () => {
    const { html, text } = testEmail({ name: 'Ayesha' });
    expect(html).toContain('#2563C0');
    expect(html).toContain('<strong style="font-size:15px;">Course Portal</strong>');
    expect(html).toContain('Sent from Course Portal.');
    expect(text).toContain('Sent from Course Portal.');
    expect(html).toContain('viewport');
    expect(html).not.toContain('<style');
    expect(html).not.toContain('<link');
  });

  it('never mention an institution', () => {
    for (const { content } of [{ content: testEmail({ name: 'A' }) }, { content: resetLink({ name: 'A', link: 'https://x.example.test/' }) }]) {
      expect(content.html).not.toMatch(/BRAC|University/i);
      expect(content.text).not.toMatch(/BRAC|University/i);
      expect(content.html).not.toContain('&middot;');
    }
  });

  it('use the banner and footer the teacher chose in every fixed email', () => {
    const branding = { header: 'Dr. Example Class', footer: 'Reply to the faculty, not this address.' };
    const contents = [
      resetLink({ branding, name: 'A', link: 'https://x.example.test/' }),
      testEmail({ branding, name: 'A' }),
      staffWelcome({ branding, name: 'A', email: 'a@example.test', password: 'p', link: 'https://x.example.test/', invitedBy: 'B' }),
      emailChanged({ branding, name: 'A', newEmail: 'a@example.test' }),
      backup({ branding, date: '2026-01-04', filename: 'f.gz' }),
    ];
    for (const content of contents) {
      expect(content.html).toContain('Dr. Example Class');
      expect(content.html).toContain('Reply to the faculty, not this address.');
      expect(content.text).toContain('Reply to the faculty, not this address.');
      expect(content.html).not.toContain('Course Portal</strong>');
      expect(content.text).not.toContain('Sent from Course Portal.');
    }
  });

  it('keep the fixed wording', () => {
    expect(resetLink({ name: 'A', link: 'https://x.example.test/' }).subject).toBe('Reset your password');
    expect(testEmail({ name: 'A' }).subject).toBe('Test email from Course Portal');
    expect(staffWelcome({ name: 'A', email: 'a@example.test', password: 'p', link: 'https://x.example.test/', invitedBy: 'B' }).text).toContain(
      'B added you to Course Portal.',
    );
    expect(emailChanged({ name: 'A', newEmail: 'n@example.test' }).text).toContain('was changed to n@example.test.');
    expect(backup({ date: '2026-01-04', filename: 'f.gz' }).subject).toBe('Course Portal backup, 2026-01-04');
  });

  it('only links http and https addresses', () => {
    const content = resetLink({ name: 'A', link: 'javascript:alert(1)' });
    expect(content.html).not.toContain('href="javascript');
  });
});
