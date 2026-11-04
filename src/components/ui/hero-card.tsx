import type { ReactNode } from 'react';
import { cn } from './cn';

export type HeroCardProps = {
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Shown below the heading, for example a row of figures. */
  children?: ReactNode;
  actions?: ReactNode;
  /** Pages with a PageHeader should use h2. */
  headingAs?: 'h1' | 'h2';
  className?: string;
};

/** The one gradient in the product: portal and dashboard headers. */
export function HeroCard({ eyebrow, title, subtitle, children, actions, headingAs: Heading = 'h1', className }: HeroCardProps) {
  return (
    <section
      className={cn(
        'relative isolate overflow-hidden rounded-2xl bg-linear-to-br from-blue-700 to-blue-500 p-5 text-white shadow-md sm:p-8',
        'dark:from-blue-800 dark:to-blue-600',
        className,
      )}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 320 240"
        className="pointer-events-none absolute -top-16 -right-20 -z-10 h-72 w-96 max-w-none text-sea-300 sm:-top-14 sm:-right-10"
        fill="none"
      >
        <circle cx="230" cy="110" r="96" stroke="currentColor" strokeOpacity="0.28" strokeWidth="2" />
        <circle cx="230" cy="110" r="64" stroke="white" strokeOpacity="0.14" strokeWidth="1.5" />
        <path d="M230 14a96 96 0 0 1 91 66" stroke="currentColor" strokeOpacity="0.95" strokeWidth="7" strokeLinecap="round" />
      </svg>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-72">
          {eyebrow ? <p className="mb-2 text-xs font-semibold tracking-wide text-blue-100 uppercase">{eyebrow}</p> : null}
          <Heading className="text-2xl leading-8 font-semibold tracking-tight sm:text-[32px] sm:leading-10">{title}</Heading>
          {subtitle ? <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100 sm:text-base">{subtitle}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children ? <div className="mt-6">{children}</div> : null}
    </section>
  );
}
