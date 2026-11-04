'use client';

import { useId, useState, type FormEvent } from 'react';
import type { CourseOption, StaffListRow } from '@/components/settings/staff-data';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog } from '@/components/ui/dialog';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { useAction } from '@/components/ui/use-action';
import { setAssistantCourses } from '@/server/actions/staff';

type Flags = { assigned: boolean; attendance: boolean; marks: boolean };

export function CourseAccessDialog({
  row,
  courseOptions,
  onClose,
}: {
  row: StaffListRow;
  courseOptions: CourseOption[];
  onClose: () => void;
}) {
  const formId = useId();
  const [flags, setFlags] = useState<Record<string, Flags>>(() => {
    const start: Record<string, Flags> = {};
    for (const assignment of row.assignments) {
      start[assignment.courseId] = { assigned: true, attendance: assignment.attendance, marks: assignment.marks };
    }
    return start;
  });
  const { run, pending } = useAction(setAssistantCourses, { successMessage: 'Course access saved.', onSuccess: onClose });

  function flagsOf(courseId: string): Flags {
    return flags[courseId] ?? { assigned: false, attendance: false, marks: false };
  }

  function set(courseId: string, change: Partial<Flags>) {
    setFlags((current) => {
      const next = { ...(current[courseId] ?? { assigned: false, attendance: false, marks: false }), ...change };
      // Giving a permission assigns the course. Removing the course clears the permissions.
      if ((change.attendance || change.marks) === true) next.assigned = true;
      if (change.assigned === false) {
        next.attendance = false;
        next.marks = false;
      }
      return { ...current, [courseId]: next };
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const assignments = courseOptions
      .filter((course) => flagsOf(course.id).assigned)
      .map((course) => ({ courseId: course.id, attendance: flagsOf(course.id).attendance, marks: flagsOf(course.id).marks }));
    void run({ staffId: row.id, assignments });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={`Course access for ${row.name}`}
      description="Assigned courses can be viewed. Attendance and Marks let them take attendance or enter marks."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            Save access
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit}>
        {courseOptions.length === 0 ? (
          <p className="text-sm text-fg-muted">There are no courses yet. Create a course first.</p>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Course</TH>
                <TH className="text-center">Assigned</TH>
                <TH className="text-center">Attendance</TH>
                <TH className="text-center">Marks</TH>
              </TR>
            </THead>
            <TBody>
              {courseOptions.map((course) => {
                const current = flagsOf(course.id);
                return (
                  <TR key={course.id}>
                    <TD>
                      <div className="font-medium">{course.label}</div>
                      <div className="text-[13px] text-fg-muted">{course.archived ? `${course.title} (archived)` : course.title}</div>
                    </TD>
                    <TD className="text-center">
                      <Checkbox
                        aria-label={`Assign ${course.label}`}
                        checked={current.assigned}
                        onChange={(event) => set(course.id, { assigned: event.target.checked })}
                      />
                    </TD>
                    <TD className="text-center">
                      <Checkbox
                        aria-label={`Attendance for ${course.label}`}
                        checked={current.attendance}
                        onChange={(event) => set(course.id, { attendance: event.target.checked })}
                      />
                    </TD>
                    <TD className="text-center">
                      <Checkbox
                        aria-label={`Marks for ${course.label}`}
                        checked={current.marks}
                        onChange={(event) => set(course.id, { marks: event.target.checked })}
                      />
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </form>
    </Dialog>
  );
}
