'use client';

import { TriangleAlert } from 'lucide-react';
import { useEffect } from 'react';
import { BrandMark } from '@/components/shell/brand-mark';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { routes } from '@/lib/routes';

export default function RootError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-canvas-subtle px-4 py-12 text-center">
      <BrandMark />
      <div className="flex max-w-sm flex-col items-center">
        <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-full bg-warning-soft text-warning [&_svg]:size-6">
          <TriangleAlert />
        </span>
        <h1 className="mt-5 text-2xl font-semibold tracking-tight text-fg">Something went wrong</h1>
        <p className="mt-2 text-sm leading-6 text-fg-muted">The page could not load. Try again, or go back to the start.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button onClick={() => retry()}>Try again</Button>
          <ButtonLink href={routes.home()}>Go to home</ButtonLink>
        </div>
      </div>
    </div>
  );
}
