import { Compass } from 'lucide-react';
import type { Metadata } from 'next';
import { ButtonLink } from '@/components/ui/button-link';
import { routes } from '@/lib/routes';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    // Also rendered inside the app shell (a missing course), so no full-screen background here.
    <div className="flex min-h-[70dvh] flex-col items-center justify-center px-4 py-12 text-center">
      <div className="flex max-w-sm flex-col items-center">
        <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary-ink [&_svg]:size-6">
          <Compass />
        </span>
        <h1 className="mt-5 text-2xl font-semibold tracking-tight text-fg">Page not found</h1>
        <p className="mt-2 text-sm leading-6 text-fg-muted">The link may be old, or you may not have access to this page.</p>
        <ButtonLink href={routes.home()} variant="primary" className="mt-6">
          Go to home
        </ButtonLink>
      </div>
    </div>
  );
}
