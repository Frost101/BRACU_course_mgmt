'use client';

import { Archive, ArchiveRestore, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useConfirm } from '@/components/ui/confirm';
import { useAction } from '@/components/ui/use-action';
import { archiveCourse, deleteCourse, unarchiveCourse } from '@/server/actions/course-settings';

type Props = {
  courseId: string;
  code: string;
  section: string;
  archived: boolean;
  counts: { students: number; marks: number; attendance: number };
};

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function DangerZoneCard({ courseId, code, section, archived, counts }: Props) {
  const confirm = useConfirm();
  const archive = useAction(archiveCourse);
  const unarchive = useAction(unarchiveCourse);
  const remove = useAction(deleteCourse);

  async function onArchive() {
    const yes = await confirm({
      title: `Archive ${code} section ${section}?`,
      body: 'The course becomes read-only. Students can still see it under past courses. You can unarchive it later.',
      confirmLabel: 'Archive course',
    });
    if (yes) await archive.run({ courseId });
  }

  async function onUnarchive() {
    const yes = await confirm({
      title: `Unarchive ${code} section ${section}?`,
      body: 'You can edit the course again.',
      confirmLabel: 'Unarchive course',
    });
    if (yes) await unarchive.run({ courseId });
  }

  async function onDelete() {
    const yes = await confirm({
      title: `Delete ${code} section ${section}?`,
      body: (
        <>
          This removes the course, {plural(counts.students, 'student enrollment', 'student enrollments')},{' '}
          {plural(counts.marks, 'mark', 'marks')} and {plural(counts.attendance, 'attendance record', 'attendance records')}. It cannot be undone.
          Download a backup first if you may need the data.
        </>
      ),
      confirmLabel: 'Delete course',
      tone: 'danger',
      typeToConfirm: code,
    });
    if (yes) await remove.run({ courseId, confirmCode: code });
  }

  return (
    <Card title="Danger zone" description="Archive a course when the semester ends. Delete it only when you are sure.">
      <ul className="flex flex-col divide-y divide-line">
        <li className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <div className="min-w-0 flex-1 basis-64">
            <p className="text-sm font-medium text-fg">{archived ? 'Unarchive this course' : 'Archive this course'}</p>
            <p className="text-[13px] leading-5 text-fg-muted">
              {archived ? 'The course is read-only now. Unarchive it to edit again.' : 'Makes the course read-only. Reads, exports and prints still work.'}
            </p>
          </div>
          {archived ? (
            <Button variant="secondary" onClick={() => void onUnarchive()} loading={unarchive.pending}>
              <ArchiveRestore aria-hidden="true" />
              Unarchive
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => void onArchive()} loading={archive.pending}>
              <Archive aria-hidden="true" />
              Archive
            </Button>
          )}
        </li>
        <li className="flex flex-wrap items-center justify-between gap-3 pt-4">
          <div className="min-w-0 flex-1 basis-64">
            <p className="text-sm font-medium text-fg">Delete this course</p>
            <p className="text-[13px] leading-5 text-fg-muted tnum">
              Removes {plural(counts.students, 'student', 'students')}, {plural(counts.marks, 'mark', 'marks')} and{' '}
              {plural(counts.attendance, 'attendance record', 'attendance records')}. Student accounts stay.
            </p>
          </div>
          <Button variant="danger" onClick={() => void onDelete()} loading={remove.pending}>
            <Trash2 aria-hidden="true" />
            Delete course
          </Button>
        </li>
      </ul>
    </Card>
  );
}
