import { cn } from './cn';

type GradeTone = 'accent' | 'primary' | 'warning' | 'danger' | 'neutral';

const toneClasses: Record<GradeTone, string> = {
  accent: 'bg-accent-soft text-accent-ink',
  primary: 'bg-primary-soft text-primary-ink',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  neutral: 'bg-surface-2 text-fg-muted',
};

function toneFor(letter: string): GradeTone {
  const first = letter.charAt(0).toUpperCase();
  if (first === 'A') return 'accent';
  if (first === 'B') return 'primary';
  if (first === 'C' || first === 'D') return 'warning';
  if (first === 'F') return 'danger';
  return 'neutral';
}

export function GradeBadge({ letter, className }: { letter: string; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex min-w-9 items-center justify-center rounded-md px-2 py-0.5 font-mono text-[13px] leading-5 font-semibold',
        toneClasses[toneFor(letter)],
        className,
      )}
    >
      {letter}
    </span>
  );
}
