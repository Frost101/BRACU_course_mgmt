'use client';

import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { suggestLecLabel, type LabelledSession } from './schedule';
import { SessionDialog } from './session-dialog';

/** Opens the class dialog with today's date, so a past class can be added and marked on the same page. */
export function NewClassButton({
  courseId,
  today,
  sessions,
}: {
  courseId: string;
  today: string;
  sessions: LabelledSession[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" />
        New class
      </Button>
      {open ? (
        <SessionDialog
          courseId={courseId}
          draft={{ id: null, date: today, label: suggestLecLabel(sessions, today), topic: '' }}
          suggestLabel={(date) => suggestLecLabel(sessions, date)}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
