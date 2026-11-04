'use client';

import { Eye, KeyRound, Pencil } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { routes } from '@/lib/routes';
import { ResetPasswordDialog } from './reset-password-dialog';
import { EditStudentDialog, type EditableStudent } from './student-dialogs';

/** Buttons in the header of the student detail page (manage only). Editing is off for archived courses. */
export function StudentDetailActions({
  courseId,
  student,
  canEdit,
  emailReady,
}: {
  courseId: string;
  student: EditableStudent;
  canEdit: boolean;
  emailReady: boolean;
}) {
  const [dialog, setDialog] = useState<'edit' | 'reset' | null>(null);
  return (
    <>
      {canEdit ? (
        <>
          <Button variant="secondary" onClick={() => setDialog('edit')}>
            <Pencil aria-hidden="true" />
            Edit
          </Button>
          <Button variant="secondary" onClick={() => setDialog('reset')}>
            <KeyRound aria-hidden="true" />
            Reset password
          </Button>
        </>
      ) : null}
      <ButtonLink href={routes.preview(courseId, student.enrollmentId)} variant="secondary">
        <Eye aria-hidden="true" />
        View as student
      </ButtonLink>
      {dialog === 'edit' ? <EditStudentDialog courseId={courseId} student={student} onClose={() => setDialog(null)} /> : null}
      {dialog === 'reset' ? (
        <ResetPasswordDialog courseId={courseId} student={student} emailReady={emailReady} onClose={() => setDialog(null)} />
      ) : null}
    </>
  );
}
