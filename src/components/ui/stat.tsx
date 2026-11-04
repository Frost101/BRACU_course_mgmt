import type { ReactNode } from 'react';
import { cn } from './cn';

export type StatTone = 'neutral' | 'primary' | 'accent' | 'warning' | 'danger';

const valueTone: Record<StatTone, string> = {
  neutral: 'text-fg',
  primary: 'text-primary-ink',
  accent: 'text-accent-ink',
  warning: 'text-warning',
  danger: 'text-danger',
};

const markerTone: Record<StatTone, string> = {
  neutral: 'bg-line-strong',
  primary: 'bg-primary',
  accent: 'bg-accent',
  warning: 'bg-warning',
  danger: 'bg-danger',
};

export type StatProps = {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  tone?: StatTone;
  className?: string;
};

export function Stat({ label, value, hint, tone = 'neutral', className }: StatProps) {
  return (
    <div className={cn('rounded-xl border border-line bg-surface p-4 shadow-sm sm:p-5', className)}>
      <div className="flex items-center gap-2 text-[13px] font-medium text-fg-muted">
        <span aria-hidden="true" className={cn('size-1.5 rounded-full', markerTone[tone])} />
        {label}
      </div>
      <div className={cn('tnum mt-2 text-[28px] leading-9 font-semibold tracking-tight', valueTone[tone])}>{value}</div>
      {hint ? <div className="mt-1 text-[13px] leading-5 text-fg-muted">{hint}</div> : null}
    </div>
  );
}
