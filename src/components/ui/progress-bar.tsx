import { cn } from './cn';
import { fillClasses, type ChartTone } from './tone';

export type ProgressBarProps = {
  value: number;
  max?: number;
  tone?: ChartTone;
  /** Accessible name. Required because the bar has no visible text of its own. */
  label: string;
  className?: string;
};

export function ProgressBar({ value, max = 100, tone = 'primary', label, className }: ProgressBarProps) {
  const ratio = max > 0 ? Math.min(Math.max(value / max, 0), 1) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(Math.max(value, 0), max)}
      className={cn('h-2 w-full overflow-hidden rounded-full bg-surface-2', className)}
    >
      <div
        className={cn('h-full rounded-full transition-[width] duration-300 ease-out', fillClasses[tone])}
        style={{ width: `${ratio * 100}%` }}
      />
    </div>
  );
}
