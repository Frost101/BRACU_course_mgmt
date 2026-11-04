import type { ReactNode } from 'react';
import { cn } from './cn';

export type EmptyStateProps = {
  icon: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
};

export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center rounded-xl border border-dashed border-line-strong bg-canvas-subtle px-6 py-12 text-center',
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="flex size-11 items-center justify-center rounded-full bg-primary-soft text-primary-ink [&_svg]:size-5"
      >
        {icon}
      </div>
      <h3 className="mt-4 text-base font-semibold text-fg">{title}</h3>
      {description ? <p className="mt-1 max-w-md text-sm leading-6 text-fg-muted">{description}</p> : null}
      {action ? <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}
