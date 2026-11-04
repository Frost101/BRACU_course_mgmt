import type { ReactNode } from 'react';
import { cn } from './cn';
import { svgStrokeClasses, type ChartTone } from './tone';

export type ProgressRingProps = {
  /** 0 to 100. */
  value: number;
  size?: number;
  stroke?: number;
  tone?: ChartTone;
  label: string;
  /** Centered content. Defaults to the rounded percentage. */
  children?: ReactNode;
  className?: string;
};

export function ProgressRing({ value, size = 72, stroke = 7, tone = 'primary', label, children, className }: ProgressRingProps) {
  const clamped = Math.min(Math.max(Number.isFinite(value) ? value : 0, 0), 100);
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      className={cn('relative inline-flex shrink-0 items-center justify-center', className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <circle cx={center} cy={center} r={radius} fill="none" strokeWidth={stroke} className="stroke-surface-2" />
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped / 100)}
          className={cn('transition-[stroke-dashoffset] duration-500 ease-out', svgStrokeClasses[tone])}
        />
      </svg>
      <span className="tnum absolute inset-0 flex items-center justify-center text-sm font-semibold text-fg">
        {children ?? `${Math.round(clamped)}%`}
      </span>
    </div>
  );
}
