import { cn } from '@/components/ui/cn';

export type BrandMarkProps = {
  size?: number;
  withText?: boolean;
  subtitle?: string;
  className?: string;
};

/** Blue ring, sea green arc and an open book. Drawn here, no logo files. */
export function BrandMark({ size = 32, withText = true, subtitle, className }: BrandMarkProps) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" role={withText ? undefined : 'img'} aria-label={withText ? undefined : 'Course Portal'} aria-hidden={withText ? true : undefined} className="shrink-0">
        <circle cx="16" cy="16" r="13.5" strokeWidth="2.25" className="stroke-primary" />
        <circle
          cx="16"
          cy="16"
          r="13.5"
          strokeWidth="2.75"
          strokeLinecap="round"
          strokeDasharray="25 60"
          transform="rotate(-62 16 16)"
          className="stroke-accent"
        />
        <g strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="stroke-primary">
          <path d="M9.2 12.4c2.4-.9 4.8-.6 6.8 1.1 2-1.7 4.4-2 6.8-1.1v8.2c-2.4-.9-4.8-.6-6.8 1.1-2-1.7-4.4-2-6.8-1.1z" />
          <path d="M16 13.5v8.2" />
        </g>
      </svg>
      {withText ? (
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="text-[15px] font-semibold tracking-tight text-fg">Course Portal</span>
          {subtitle ? <span className="truncate text-xs text-fg-muted">{subtitle}</span> : null}
        </span>
      ) : null}
    </span>
  );
}
