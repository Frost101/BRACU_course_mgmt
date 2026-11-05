'use client';

import { Play } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useAction } from '@/components/ui/use-action';
import { isISODate } from '@/lib/dates';
import { routes } from '@/lib/routes';
import { createSession } from '@/server/actions/attendance';
import { suggestLecLabel, type LabelledSession } from './schedule';

/**
 * Pick a date, then open the class on it. One class on that date opens directly, several show the
 * chooser, none creates a class first. Nothing is written while rendering.
 */
export function OpenClassForm({
  courseId,
  defaultDate,
  sessions,
}: {
  courseId: string;
  defaultDate: string;
  sessions: LabelledSession[];
}) {
  const router = useRouter();
  const formId = useId();
  const [date, setDate] = useState(defaultDate);
  const { run, pending, fieldErrors } = useAction(createSession, {
    onSuccess: (data) => router.replace(routes.attendanceTake(courseId, data.sessionId)),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!isISODate(date)) return;
    const sameDay = sessions.filter((session) => session.date === date);
    const [only] = sameDay;
    if (only && sameDay.length === 1) {
      router.push(routes.attendanceTake(courseId, only.id));
      return;
    }
    if (sameDay.length > 1) {
      router.push(`${routes.attendanceTake(courseId)}?date=${date}`);
      return;
    }
    void run({ courseId, date, label: suggestLecLabel(sessions, date) });
  }

  return (
    <form id={formId} onSubmit={submit} className="flex w-full max-w-xs flex-col items-stretch gap-3 text-left sm:flex-row sm:items-end">
      <Field label="Date" error={fieldErrors.date} className="flex-1">
        <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
      </Field>
      <Button type="submit" loading={pending} disabled={!isISODate(date)}>
        <Play aria-hidden="true" />
        Open class
      </Button>
    </form>
  );
}
