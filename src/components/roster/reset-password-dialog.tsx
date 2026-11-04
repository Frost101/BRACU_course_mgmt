'use client';

import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { CopyButton } from '@/components/ui/copy-button';
import { Dialog } from '@/components/ui/dialog';
import { useAction } from '@/components/ui/use-action';
import { resetStudentPassword } from '@/server/actions/roster';

export type ResettableStudent = { enrollmentId: string; studentCode: string; name: string; email: string | null };

type Issued = {
  password: string;
  emailRequested: boolean;
  emailSent: boolean;
  emailError: string | null;
};

/**
 * Two steps in one dialog: confirm, then show the new password once. The password lives only in this
 * component's state and is gone when the dialog closes.
 */
export function ResetPasswordDialog({
  courseId,
  student,
  emailReady,
  onClose,
}: {
  courseId: string;
  student: ResettableStudent;
  /** True when the server can send email (SMTP and APP_URL are set). */
  emailReady: boolean;
  onClose: () => void;
}) {
  const formId = useId();
  const canEmail = emailReady && student.email !== null;
  const [sendEmail, setSendEmail] = useState(false);
  const [issued, setIssued] = useState<Issued | null>(null);
  const { run, pending } = useAction(resetStudentPassword);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const result = await run({ courseId, enrollmentId: student.enrollmentId, sendEmail: canEmail && sendEmail });
    if (result.ok) {
      const { password, emailRequested, emailSent, emailError } = result.data;
      setIssued({ password, emailRequested, emailSent, emailError });
    }
  }

  if (issued !== null) {
    return (
      <Dialog
        open
        onClose={onClose}
        title="New password"
        description={`${student.name} (${student.studentCode}) can sign in with this password now. It is shown only once.`}
        footer={
          <Button onClick={onClose} data-autofocus="">
            Done
          </Button>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-canvas-subtle px-4 py-3">
            <code className="font-mono text-xl font-semibold tracking-wide break-all text-fg" data-testid="new-password">
              {issued.password}
            </code>
            <CopyButton text={issued.password} label="Copy password" />
          </div>
          {issued.emailRequested ? (
            issued.emailSent ? (
              <p className="text-sm text-fg-muted">Emailed to {student.email}.</p>
            ) : (
              <p role="alert" className="text-sm text-danger">
                The email was not sent: {issued.emailError ?? 'unknown error'}. Copy the password and share it yourself.
              </p>
            )
          ) : (
            <p className="text-sm text-fg-muted">Copy it now and share it with the student.</p>
          )}
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Reset password"
      description={`${student.name} (${student.studentCode}) will get a new password. The old one stops working and any open sessions end.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending} data-autofocus="">
            Reset password
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        {canEmail ? (
          <Checkbox
            checked={sendEmail}
            onChange={(event) => setSendEmail(event.target.checked)}
            label="Email the new password"
            description={`Sends it to ${student.email}.`}
          />
        ) : (
          <p className="text-sm text-fg-muted">
            {!emailReady ? 'Email is not set up, so you will share the password yourself.' : 'This student has no email on file, so you will share the password yourself.'}
          </p>
        )}
      </form>
    </Dialog>
  );
}
