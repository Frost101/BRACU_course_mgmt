import type { ReactNode } from 'react';
import { BrandMark } from '@/components/shell/brand-mark';
import { ThemeToggle } from '@/components/shell/theme-toggle';
import { getEnv } from '@/lib/env';

export type AuthLayoutProps = {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  /** Small links under the card. */
  footer?: ReactNode;
  /** Card width on the right. Default 'sm'. */
  width?: 'sm' | 'md';
};

/**
 * Sign-in, forgot and reset pages. Two columns from 1024 px: a brand panel on the left, the form card on the right.
 * One column below that.
 */
export function AuthLayout({ title, description, children, footer, width = 'sm' }: AuthLayoutProps) {
  const institution = getEnv().institutionName;
  return (
    <div className="grid min-h-dvh bg-canvas lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative isolate hidden overflow-hidden bg-linear-to-br from-blue-800 via-blue-700 to-blue-500 text-on-primary lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16 dark:from-blue-950 dark:via-blue-900 dark:to-blue-700">
        <svg
          aria-hidden="true"
          viewBox="0 0 520 520"
          className="pointer-events-none absolute -right-36 -bottom-40 -z-10 size-[640px] max-w-none text-sea-300"
          fill="none"
        >
          <circle cx="260" cy="260" r="240" stroke="currentColor" strokeOpacity="0.22" strokeWidth="2" />
          <circle cx="260" cy="260" r="170" stroke="white" strokeOpacity="0.12" strokeWidth="1.5" />
          <circle cx="260" cy="260" r="100" stroke="white" strokeOpacity="0.1" strokeWidth="1.5" />
          <path d="M260 20a240 240 0 0 1 207 120" stroke="currentColor" strokeOpacity="0.95" strokeWidth="9" strokeLinecap="round" />
        </svg>
        <span className="inline-flex w-fit rounded-xl bg-on-primary p-2 shadow-md">
          <BrandMark size={30} withText={false} />
        </span>
        <div>
          <p className="text-xs font-semibold tracking-widest text-blue-100 uppercase">{institution}</p>
          <p className="mt-3 text-4xl leading-tight font-semibold tracking-tight xl:text-5xl">Course Portal</p>
          <p className="mt-4 max-w-sm text-base leading-7 text-blue-100">Attendance, marks and results for your courses.</p>
        </div>
      </aside>

      <div className="relative flex min-w-0 flex-col bg-canvas-subtle px-4 py-6 sm:px-8">
        <div className="flex items-center justify-between lg:justify-end">
          <BrandMark subtitle={institution} className="lg:hidden" />
          <ThemeToggle />
        </div>
        <div className="flex flex-1 items-center justify-center py-8 sm:py-12">
          <div className={width === 'md' ? 'w-full max-w-md' : 'w-full max-w-sm'}>
            <div className="rounded-2xl border border-line bg-surface p-6 shadow-md sm:p-8">
              <h1 className="text-2xl leading-8 font-semibold tracking-tight text-fg">{title}</h1>
              {description ? <div className="mt-1.5 text-sm leading-6 text-fg-muted">{description}</div> : null}
              <div className="mt-6">{children}</div>
            </div>
            {footer ? <div className="mt-5 text-center text-sm text-fg-muted">{footer}</div> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
