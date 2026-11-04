const SHOWN = 4;

/** One line naming the students who will be left out, so nobody is missed by surprise. */
export function SkippedNote({ names, reason = 'no email on file' }: { names: readonly string[]; reason?: string }) {
  if (names.length === 0) return null;
  const shown = names.slice(0, SHOWN).join(', ');
  const more = names.length > SHOWN ? ` and ${names.length - SHOWN} more` : '';
  return (
    <p className="text-[13px] leading-5 text-fg-muted">
      Skipped, {reason}: {shown}
      {more}.
    </p>
  );
}
