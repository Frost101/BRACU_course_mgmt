import type { ReactNode } from 'react';
import { cn } from './cn';

export type BadgeTone = 'neutral' | 'primary' | 'accent' | 'warning' | 'danger';

export const badgeToneClasses: Record<BadgeTone, string> = {
  neutral: 'bg-surface-2 text-fg-muted',
  primary: 'bg-primary-soft text-primary-ink',
  accent: 'bg-accent-soft text-accent-ink',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
};

const dotClasses: Record<BadgeTone, string> = {
  neutral: 'bg-fg-faint',
  primary: 'bg-primary',
  accent: 'bg-accent',
  warning: 'bg-warning',
  danger: 'bg-danger',
};

export type BadgeProps = {
  tone?: BadgeTone;
  dot?: boolean;
  className?: string;
  children: ReactNode;
};

export function Badge({ tone = 'neutral', dot = false, className, children }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs leading-5 font-medium whitespace-nowrap',
        badgeToneClasses[tone],
        className,
      )}
    >
      {dot ? <span aria-hidden="true" className={cn('size-1.5 rounded-full', dotClasses[tone])} /> : null}
      {children}
    </span>
  );
}
