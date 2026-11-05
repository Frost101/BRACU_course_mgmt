// Pure text helpers for the placeholder buttons.

export type Inserted = { value: string; cursor: number };

/** Puts `text` where the selection is. The caret ends after the inserted text. */
export function insertAt(value: string, start: number, end: number, text: string): Inserted {
  const from = Math.max(0, Math.min(start, value.length));
  const to = Math.max(from, Math.min(end, value.length));
  return { value: value.slice(0, from) + text + value.slice(to), cursor: from + text.length };
}

function breakBefore(before: string): string {
  if (before === '' || before.endsWith('\n\n')) return '';
  return before.endsWith('\n') ? '\n' : '\n\n';
}

function breakAfter(after: string): string {
  if (after === '' || after.startsWith('\n\n')) return '';
  return after.startsWith('\n') ? '\n' : '\n\n';
}

/** Puts a block placeholder such as {details} on a line of its own, set apart by blank lines. */
export function insertBlock(value: string, start: number, end: number, text: string): Inserted {
  const from = Math.max(0, Math.min(start, value.length));
  const to = Math.max(from, Math.min(end, value.length));
  const before = value.slice(0, from);
  const after = value.slice(to);
  const lead = breakBefore(before);
  const tail = breakAfter(after);
  return { value: before + lead + text + tail + after, cursor: before.length + lead.length + text.length };
}
