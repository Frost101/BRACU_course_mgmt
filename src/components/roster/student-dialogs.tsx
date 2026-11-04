'use client';

import { Plus } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAction } from '@/components/ui/use-action';
import { addStudent, updateStudent } from '@/server/actions/roster';

/** Blank gives null (auto number). Anything else must be a whole number, or the result is the string 'invalid'. */
function parseSerial(text: string): number | null | 'invalid' {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  return /^\d{1,7}$/.test(trimmed) ? Number(trimmed) : 'invalid';
}

const SERIAL_ERROR = 'Enter a whole number.';

export function AddStudentButton({ courseId }: { courseId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" />
        Add student
      </Button>
      {open ? <AddStudentDialog courseId={courseId} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function AddStudentDialog({ courseId, onClose }: { courseId: string; onClose: () => void }) {
  const formId = useId();
  const [studentCode, setStudentCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [serial, setSerial] = useState('');
  const [serialError, setSerialError] = useState<string | null>(null);
  const { run, pending, fieldErrors } = useAction(addStudent, { onSuccess: onClose });

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = parseSerial(serial);
    if (parsed === 'invalid') {
      setSerialError(SERIAL_ERROR);
      return;
    }
    setSerialError(null);
    await run({ courseId, studentCode, name, email, serial: parsed });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Add student"
      description="Adds one student to this course. Use Import to add many at once."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            Add student
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Student ID" error={fieldErrors.studentCode}>
          <Input
            value={studentCode}
            onChange={(event) => setStudentCode(event.target.value)}
            className="font-mono"
            autoComplete="off"
            maxLength={32}
            required
            data-autofocus=""
          />
        </Field>
        <Field label="Name" error={fieldErrors.name}>
          <Input value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" maxLength={200} required />
        </Field>
        <Field label="Email" hint="Optional. Students can sign in with it." error={fieldErrors.email}>
          <Input
            type="email"
            inputMode="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={254}
          />
        </Field>
        <Field label="Sl" hint="Leave blank to use the next number." error={serialError ?? fieldErrors.serial}>
          <Input value={serial} onChange={(event) => setSerial(event.target.value)} inputMode="numeric" autoComplete="off" className="max-w-28" />
        </Field>
      </form>
    </Dialog>
  );
}

export type EditableStudent = {
  enrollmentId: string;
  studentCode: string;
  name: string;
  email: string | null;
  serial: number | null;
  note: string | null;
};

export function EditStudentDialog({ courseId, student, onClose }: { courseId: string; student: EditableStudent; onClose: () => void }) {
  const formId = useId();
  const [name, setName] = useState(student.name);
  const [email, setEmail] = useState(student.email ?? '');
  const [serial, setSerial] = useState(student.serial === null ? '' : String(student.serial));
  const [note, setNote] = useState(student.note ?? '');
  const [serialError, setSerialError] = useState<string | null>(null);
  const { run, pending, fieldErrors } = useAction(updateStudent, { onSuccess: onClose });

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = parseSerial(serial);
    if (parsed === 'invalid') {
      setSerialError(SERIAL_ERROR);
      return;
    }
    setSerialError(null);
    await run({ courseId, enrollmentId: student.enrollmentId, name, email, serial: parsed, note });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Edit student"
      description={
        <>
          ID <span className="font-mono">{student.studentCode}</span>. Name and email change for this student in every course.
        </>
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            Save
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Name" error={fieldErrors.name}>
          <Input value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" maxLength={200} required data-autofocus="" />
        </Field>
        <Field label="Email" error={fieldErrors.email}>
          <Input
            type="email"
            inputMode="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={254}
          />
        </Field>
        <Field label="Sl" error={serialError ?? fieldErrors.serial}>
          <Input value={serial} onChange={(event) => setSerial(event.target.value)} inputMode="numeric" autoComplete="off" className="max-w-28" />
        </Field>
        <Field label="Note" hint="Only you see this." error={fieldErrors.note}>
          <Textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} maxLength={1000} />
        </Field>
      </form>
    </Dialog>
  );
}
