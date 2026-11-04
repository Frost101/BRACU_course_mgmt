import type { ReactNode } from 'react';
import { cn } from './cn';

export type CardProps = {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  /** Use 'none' when the content (a table, a list) should reach the card edges. */
  padding?: 'md' | 'none';
  headingAs?: 'h2' | 'h3';
  className?: string;
  children?: ReactNode;
};

function bodyClasses(padding: 'md' | 'none', hasHeader: boolean): string {
  if (padding === 'none') return hasHeader ? 'mt-4 border-t border-line' : '';
  return hasHeader ? 'px-4 pt-3 pb-4 sm:px-5 sm:pb-5' : 'p-4 sm:p-5';
}

export function Card({
  title,
  description,
  actions,
  footer,
  padding = 'md',
  headingAs: Heading = 'h2',
  className,
  children,
}: CardProps) {
  const hasHeader = Boolean(title || description || actions);
  return (
    <section className={cn('overflow-hidden rounded-xl border border-line bg-surface shadow-sm', className)}>
      {hasHeader ? (
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 pt-4 sm:px-5 sm:pt-5">
          <div className="min-w-0">
            {title ? <Heading className="text-[15px] leading-6 font-semibold text-fg">{title}</Heading> : null}
            {description ? <p className="mt-0.5 text-[13px] leading-5 text-fg-muted">{description}</p> : null}
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}
      {children ? <div className={bodyClasses(padding, hasHeader)}>{children}</div> : null}
      {footer ? <footer className="border-t border-line bg-canvas-subtle px-4 py-3 sm:px-5">{footer}</footer> : null}
    </section>
  );
}
