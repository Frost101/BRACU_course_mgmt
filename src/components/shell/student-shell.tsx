import Link from 'next/link';
import type { ReactNode } from 'react';
import { AccountMenu } from '@/components/auth/account-menu';
import { routes } from '@/lib/routes';
import { BrandMark } from './brand-mark';
import { ThemeToggle } from './theme-toggle';

/** Top bar and a 1100 px content column for the student portal. */
export function StudentShell({ student, children }: { student: { name: string }; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas">
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-surface px-3 py-2 text-sm font-medium text-fg shadow-pop focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      {/* Same look as TopBar, but boxed to the 1100 px content column so the brand lines up with the page. */}
      <header data-print-hide="" className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur supports-[backdrop-filter]:bg-canvas/75">
        <div className="mx-auto flex h-14 w-full max-w-[1100px] items-center gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Link href={routes.me()} aria-label="Course Portal home" className="rounded-lg">
              <span className="hidden sm:block">
                <BrandMark />
              </span>
              <span className="sm:hidden">
                <BrandMark withText={false} />
              </span>
            </Link>
            <nav aria-label="Main" className="sm:ml-2">
              <Link
                href={routes.me()}
                className="inline-flex h-9 items-center rounded-lg px-3 text-sm font-medium text-fg-muted transition-colors duration-150 hover:bg-surface-2 hover:text-fg"
              >
                My courses
              </Link>
            </nav>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <ThemeToggle />
            <AccountMenu name={student.name} />
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-[1100px] px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
    </div>
  );
}
