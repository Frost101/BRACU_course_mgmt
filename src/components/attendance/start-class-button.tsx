'use client';

import { Play } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { useAction } from '@/components/ui/use-action';
import { routes } from '@/lib/routes';
import { createSession } from '@/server/actions/attendance';

/** Creates today's class on click, then opens the take page for it. Nothing is written while rendering. */
export function StartClassButton({ courseId, date, label }: { courseId: string; date: string; label: string }) {
  const router = useRouter();
  const { run, pending } = useAction(createSession, {
    onSuccess: (data) => router.replace(routes.attendanceTake(courseId, data.sessionId)),
  });
  return (
    <Button loading={pending} onClick={() => void run({ courseId, date, label })}>
      <Play aria-hidden="true" />
      Start today&apos;s class
    </Button>
  );
}
