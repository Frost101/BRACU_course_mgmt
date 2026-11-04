// Pure: no env, no db. Callers pass institutionName. Every inserted value goes through escapeHtml.
import { fmt } from '@/lib/format';

export type EmailContent = { subject: string; html: string; text: string };

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);
}

const BLUE = '#2563C0';
const TEXT = '#0B0F14';
const MUTED = '#5B6675';
const LINE = '#E3E8EF';
const SOFT = '#F6F8FB';
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

type Block =
  | { kind: 'p'; text: string }
  | { kind: 'lines'; rows: Array<{ label: string; value: string }> }
  | { kind: 'code'; label: string; value: string }
  | { kind: 'button'; label: string; href: string }
  | { kind: 'table'; head: string[]; rows: string[][] };

function safeHref(href: string): string | null {
  return /^https?:\/\//i.test(href) ? href : null;
}

function renderBlockHtml(block: Block): string {
  switch (block.kind) {
    case 'p':
      return `<p style="margin:0 0 16px;font-size:16px;line-height:1.55;color:${TEXT};">${escapeHtml(block.text).replace(/\n/g, '<br>')}</p>`;
    case 'lines': {
      const rows = block.rows
        .map(
          (row) =>
            `<tr><td style="padding:6px 12px 6px 0;font-size:14px;color:${MUTED};white-space:nowrap;vertical-align:top;">${escapeHtml(row.label)}</td>` +
            `<td style="padding:6px 0;font-size:16px;color:${TEXT};">${escapeHtml(row.value)}</td></tr>`,
        )
        .join('');
      return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border-collapse:collapse;">${rows}</table>`;
    }
    case 'code':
      return (
        `<div style="margin:0 0 16px;padding:12px 14px;background:${SOFT};border:1px solid ${LINE};border-radius:8px;">` +
        `<div style="font-size:13px;color:${MUTED};margin-bottom:4px;">${escapeHtml(block.label)}</div>` +
        `<div style="font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:18px;color:${TEXT};word-break:break-all;">${escapeHtml(block.value)}</div></div>`
      );
    case 'button': {
      const href = safeHref(block.href);
      if (href === null) return `<p style="margin:0 0 16px;font-size:16px;color:${TEXT};">${escapeHtml(block.href)}</p>`;
      return (
        `<p style="margin:0 0 8px;"><a href="${escapeHtml(href)}" style="display:inline-block;padding:12px 20px;background:${BLUE};color:#FFFFFF;` +
        `text-decoration:none;border-radius:8px;font-size:16px;font-weight:600;">${escapeHtml(block.label)}</a></p>` +
        `<p style="margin:0 0 16px;font-size:13px;line-height:1.5;color:${MUTED};word-break:break-all;">${escapeHtml(href)}</p>`
      );
    }
    case 'table': {
      const head = block.head
        .map((cell) => `<th align="left" style="padding:8px 10px;font-size:13px;color:${MUTED};border-bottom:1px solid ${LINE};">${escapeHtml(cell)}</th>`)
        .join('');
      const body = block.rows
        .map(
          (row) =>
            `<tr>${row
              .map((cell) => `<td style="padding:8px 10px;font-size:15px;color:${TEXT};border-bottom:1px solid ${LINE};">${escapeHtml(cell)}</td>`)
              .join('')}</tr>`,
        )
        .join('');
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border-collapse:collapse;"><tr>${head}</tr>${body}</table>`;
    }
  }
}

function renderBlockText(block: Block): string {
  switch (block.kind) {
    case 'p':
      return block.text;
    case 'lines':
      return block.rows.map((row) => `${row.label}: ${row.value}`).join('\n');
    case 'code':
      return `${block.label}: ${block.value}`;
    case 'button':
      return `${block.label}: ${block.href}`;
    case 'table':
      return [block.head.join(' | '), ...block.rows.map((row) => row.join(' | '))].join('\n');
  }
}

function layout(institutionName: string, rawSubject: string, blocks: Block[], footer: string): EmailContent {
  const subject = rawSubject.replace(/[\r\n]+/g, ' ').trim();
  const body = blocks.map(renderBlockHtml).join('');
  const html =
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>${escapeHtml(subject)}</title></head>` +
    `<body style="margin:0;padding:0;background:${SOFT};font-family:${FONT};">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${SOFT};"><tr><td align="center" style="padding:16px 12px;">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border:1px solid ${LINE};border-radius:12px;overflow:hidden;">` +
    `<tr><td style="background:${BLUE};padding:12px 24px;color:#FFFFFF;font-size:14px;">` +
    `<strong style="font-size:15px;">${escapeHtml(institutionName)}</strong> <span style="opacity:0.85;">&middot; Course Portal</span></td></tr>` +
    `<tr><td style="padding:24px;">${body}</td></tr>` +
    `<tr><td style="padding:0 24px 20px;font-size:12px;line-height:1.5;color:${MUTED};">${escapeHtml(footer)}</td></tr>` +
    `</table></td></tr></table></body></html>`;
  const text = `${blocks.map(renderBlockText).join('\n\n')}\n\n${footer}\n`;
  return { subject, html, text };
}

function footerFor(institutionName: string): string {
  return `Sent by Course Portal for ${institutionName}.`;
}

function greeting(name: string): Block {
  return { kind: 'p', text: `Hi ${name},` };
}

function signature(facultyName: string): Block {
  return { kind: 'p', text: `${facultyName}` };
}

type Base = { institutionName: string };

export type ResetLinkInput = Base & { name: string; link: string; minutes?: number };

export function resetLink(input: ResetLinkInput): EmailContent {
  const minutes = input.minutes ?? 30;
  return layout(
    input.institutionName,
    'Reset your password',
    [
      greeting(input.name),
      { kind: 'p', text: `Use the button below to choose a new password. The link works once and expires in ${minutes} minutes.` },
      { kind: 'button', label: 'Choose a new password', href: input.link },
      { kind: 'p', text: 'If you did not ask for this, you can ignore this email. Your password has not changed.' },
    ],
    footerFor(input.institutionName),
  );
}

export type CredentialsInput = Base & {
  name: string;
  courseLabel: string;
  facultyName: string;
  link: string;
  studentCode: string;
  email: string | null;
  password: string;
};

export function credentials(input: CredentialsInput): EmailContent {
  const loginRows = [{ label: 'Student ID', value: input.studentCode }];
  if (input.email !== null) loginRows.push({ label: 'Email', value: input.email });
  return layout(
    input.institutionName,
    `Your ${input.courseLabel} portal login`,
    [
      greeting(input.name),
      { kind: 'p', text: `The portal for ${input.courseLabel} is ready. You can see your attendance and marks there.` },
      { kind: 'button', label: 'Open the portal', href: input.link },
      { kind: 'p', text: 'Sign in with your email or student ID and this password:' },
      { kind: 'lines', rows: loginRows },
      { kind: 'code', label: 'Password', value: input.password },
      { kind: 'p', text: 'You can change the password after you sign in. Any older password stops working.' },
      signature(input.facultyName),
    ],
    footerFor(input.institutionName),
  );
}

export type MarksInput = Base & {
  name: string;
  courseLabel: string;
  facultyName: string;
  itemName: string;
  score: number | null;
  max: number;
  classAverage?: number | null;
  link: string;
};

function markText(score: number | null, max: number): string {
  return score === null ? 'Not entered' : `${fmt(score)} out of ${fmt(max)}`;
}

export function marks(input: MarksInput): EmailContent {
  const rows = [
    { label: 'Item', value: input.itemName },
    { label: 'Your mark', value: markText(input.score, input.max) },
  ];
  if (input.classAverage !== undefined && input.classAverage !== null) {
    rows.push({ label: 'Class average', value: `${fmt(input.classAverage)} out of ${fmt(input.max)}` });
  }
  return layout(
    input.institutionName,
    `${input.courseLabel}: ${input.itemName} marks`,
    [
      greeting(input.name),
      { kind: 'p', text: `Your ${input.itemName} marks for ${input.courseLabel} are in.` },
      { kind: 'lines', rows },
      { kind: 'button', label: 'See all your marks', href: input.link },
      signature(input.facultyName),
    ],
    footerFor(input.institutionName),
  );
}

export type ReportInput = Base & {
  name: string;
  courseLabel: string;
  facultyName: string;
  attendance: { percent: number | null; remark: string | null; attended: number | null; held: number | null } | null;
  marks: Array<{ item: string; score: number | null; max: number }>;
  link: string;
};

export function report(input: ReportInput): EmailContent {
  const blocks: Block[] = [greeting(input.name), { kind: 'p', text: `Here is where you stand in ${input.courseLabel}.` }];
  if (input.attendance !== null) {
    const rows = [
      { label: 'Attendance', value: input.attendance.percent === null ? 'Not available' : `${fmt(input.attendance.percent, 1)}%` },
    ];
    if (input.attendance.remark) rows.push({ label: 'Remark', value: input.attendance.remark });
    if (input.attendance.attended !== null && input.attendance.held !== null) {
      rows.push({ label: 'Classes', value: `${fmt(input.attendance.attended)} of ${fmt(input.attendance.held)}` });
    }
    blocks.push({ kind: 'lines', rows });
  }
  if (input.marks.length > 0) {
    blocks.push({
      kind: 'table',
      head: ['Item', 'Mark'],
      rows: input.marks.map((m) => [m.item, markText(m.score, m.max)]),
    });
  } else {
    blocks.push({ kind: 'p', text: 'No marks are published yet.' });
  }
  blocks.push({ kind: 'button', label: 'Open the portal', href: input.link }, signature(input.facultyName));
  return layout(input.institutionName, `${input.courseLabel}: your report`, blocks, footerFor(input.institutionName));
}

export type AttendanceWarningInput = Base & {
  name: string;
  courseLabel: string;
  facultyName: string;
  percent: number | null;
  threshold: number;
  canStillMiss: number | null;
  link: string;
};

export function attendanceWarning(input: AttendanceWarningInput): EmailContent {
  const percentText = input.percent === null ? 'below the limit' : `${fmt(input.percent, 1)}%`;
  const blocks: Block[] = [
    greeting(input.name),
    {
      kind: 'p',
      text: `Your attendance in ${input.courseLabel} is ${percentText}. You need at least ${fmt(input.threshold)}% to sit the final exam.`,
    },
  ];
  if (input.canStillMiss !== null) {
    blocks.push({
      kind: 'p',
      text:
        input.canStillMiss < 0
          ? 'Even if you attend every remaining class, you may stay below the limit. Please talk to me.'
          : `You can miss ${input.canStillMiss} more ${input.canStillMiss === 1 ? 'class' : 'classes'} and still reach it.`,
    });
  }
  blocks.push({ kind: 'button', label: 'See your attendance', href: input.link }, signature(input.facultyName));
  return layout(input.institutionName, `${input.courseLabel}: attendance warning`, blocks, footerFor(input.institutionName));
}

export type TestInput = Base & { name: string };

export function test(input: TestInput): EmailContent {
  return layout(
    input.institutionName,
    'Test email from Course Portal',
    [
      greeting(input.name),
      { kind: 'p', text: 'This is a test email. If you can read it, email is set up correctly.' },
    ],
    footerFor(input.institutionName),
  );
}

export type StaffWelcomeInput = Base & { name: string; email: string; password: string; link: string; invitedBy: string };

export function staffWelcome(input: StaffWelcomeInput): EmailContent {
  return layout(
    input.institutionName,
    'Your Course Portal account',
    [
      greeting(input.name),
      { kind: 'p', text: `${input.invitedBy} added you to Course Portal.` },
      { kind: 'button', label: 'Sign in', href: input.link },
      { kind: 'lines', rows: [{ label: 'Email', value: input.email }] },
      { kind: 'code', label: 'Temporary password', value: input.password },
      { kind: 'p', text: 'You will be asked to choose a new password when you sign in.' },
    ],
    footerFor(input.institutionName),
  );
}

export type EmailChangedInput = Base & { name: string; newEmail: string };

export function emailChanged(input: EmailChangedInput): EmailContent {
  return layout(
    input.institutionName,
    'Your sign-in email was changed',
    [
      greeting(input.name),
      { kind: 'p', text: `The sign-in email for your Course Portal account was changed to ${input.newEmail}.` },
      { kind: 'p', text: 'If this was not you, contact the owner of the portal right away.' },
    ],
    footerFor(input.institutionName),
  );
}

export type BackupInput = Base & { date: string; filename: string };

export function backup(input: BackupInput): EmailContent {
  return layout(
    input.institutionName,
    `Course Portal backup, ${input.date}`,
    [
      { kind: 'p', text: `The weekly backup is attached as ${input.filename}.` },
      { kind: 'p', text: 'Keep it somewhere safe. It holds student names and marks. It does not hold passwords.' },
    ],
    footerFor(input.institutionName),
  );
}
