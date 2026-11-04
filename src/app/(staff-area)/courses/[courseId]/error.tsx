'use client';

import { TriangleAlert } from 'lucide-react';
import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { EmptyState } from '@/components/ui/empty-state';
import { routes } from '@/lib/routes';

export default function CourseError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <EmptyState
      icon={<TriangleAlert />}
      title="This page could not load"
      description="Something went wrong on our side. Try again, and if it keeps happening, go back to the dashboard."
      action={
        <>
          <Button onClick={() => retry()}>Try again</Button>
          <ButtonLink href={routes.dashboard()}>Dashboard</ButtonLink>
        </>
      }
    />
  );
}
