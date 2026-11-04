'use client';

import { Plus, UserRound } from 'lucide-react';
import { useState } from 'react';
import { AddAssistantDialog, PasswordShownDialog, type ShownPassword } from '@/components/settings/staff-dialogs';
import { CourseAccessDialog } from '@/components/settings/course-access-dialog';
import type { CourseOption, StaffListRow } from '@/components/settings/staff-data';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useConfirm } from '@/components/ui/confirm';
import { EmptyState } from '@/components/ui/empty-state';
import { Menu } from '@/components/ui/menu';
import { PageHeader } from '@/components/ui/page-header';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { useAction } from '@/components/ui/use-action';
import { resetStaffPassword, setStaffActive } from '@/server/actions/staff';

type Props = {
  rows: StaffListRow[];
  courseOptions: CourseOption[];
  emailReady: boolean;
  currentStaffId: string;
};

export function StaffTable({ rows, courseOptions, emailReady, currentStaffId }: Props) {
  const confirm = useConfirm();
  const [adding, setAdding] = useState(false);
  const [accessFor, setAccessFor] = useState<StaffListRow | null>(null);
  const [shown, setShown] = useState<ShownPassword | null>(null);
  const reset = useAction(resetStaffPassword);
  const active = useAction(setStaffActive);
  const assistants = rows.filter((row) => row.role === 'assistant').length;

  async function onReset(row: StaffListRow) {
    const yes = await confirm({
      title: `Reset password for ${row.name}?`,
      body: 'Their old password stops working and they are signed out everywhere. You will see the new password once.',
      confirmLabel: 'Reset password',
      tone: 'danger',
    });
    if (!yes) return;
    const result = await reset.run({ staffId: row.id });
    if (result.ok) setShown({ title: 'New password', name: result.data.name, email: result.data.email, password: result.data.password, emailed: null });
  }

  async function onToggle(row: StaffListRow) {
    if (row.active) {
      const yes = await confirm({
        title: `Deactivate ${row.name}?`,
        body: 'They are signed out everywhere and cannot sign in until you activate them again.',
        confirmLabel: 'Deactivate',
        tone: 'danger',
      });
      if (!yes) return;
    }
    await active.run({ staffId: row.id, active: !row.active });
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Staff"
        description={`${assistants} ${assistants === 1 ? 'assistant' : 'assistants'}. Assistants see only the courses you give them.`}
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" />
            Add assistant
          </Button>
        }
      />
      <Card padding="none">
        {rows.length === 0 ? (
          <EmptyState icon={<UserRound aria-hidden="true" />} title="No staff yet" />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Name</TH>
                <TH>Role</TH>
                <TH>Status</TH>
                <TH>Courses</TH>
                <TH>Last sign-in</TH>
                <TH className="w-12">
                  <span className="sr-only">Actions</span>
                </TH>
              </TR>
            </THead>
            <TBody>
              {rows.map((row) => (
                <TR key={row.id} className={row.active ? undefined : 'text-fg-muted'}>
                  <TD>
                    <div className="font-medium">
                      {row.name}
                      {row.id === currentStaffId ? <span className="ml-2 text-xs font-normal text-fg-muted">You</span> : null}
                    </div>
                    <div className="text-[13px] text-fg-muted">{row.email}</div>
                  </TD>
                  <TD>
                    <Badge tone={row.role === 'owner' ? 'primary' : 'neutral'}>{row.role === 'owner' ? 'Owner' : 'Assistant'}</Badge>
                  </TD>
                  <TD>
                    <Badge tone={row.active ? 'accent' : 'neutral'} dot>
                      {row.active ? 'Active' : 'Inactive'}
                    </Badge>
                  </TD>
                  <TD className="min-w-56">
                    {row.role === 'owner' ? (
                      <span className="text-fg-muted">All courses</span>
                    ) : row.assignments.length === 0 ? (
                      <span className="text-fg-muted">None</span>
                    ) : (
                      <ul className="flex flex-col gap-1">
                        {row.assignments.map((assignment) => (
                          <li key={assignment.courseId} className="text-[13px] leading-5">
                            <span className="font-medium text-fg">{assignment.label}</span>{' '}
                            <span className="text-fg-muted">{permissionText(assignment)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </TD>
                  <TD className="whitespace-nowrap text-fg-muted tnum">{row.lastLogin ?? 'Never'}</TD>
                  <TD>
                    {row.role === 'owner' ? null : (
                      <Menu
                        label={`Actions for ${row.name}`}
                        items={[
                          { label: 'Course access', onSelect: () => setAccessFor(row) },
                          { label: 'Reset password', onSelect: () => void onReset(row) },
                          row.active
                            ? { label: 'Deactivate', tone: 'danger', onSelect: () => void onToggle(row) }
                            : { label: 'Activate', onSelect: () => void onToggle(row) },
                        ]}
                      />
                    )}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
      {adding ? (
        <AddAssistantDialog
          emailReady={emailReady}
          onClose={() => setAdding(false)}
          onCreated={(password) => {
            setAdding(false);
            setShown(password);
          }}
        />
      ) : null}
      {accessFor !== null ? (
        <CourseAccessDialog row={accessFor} courseOptions={courseOptions} onClose={() => setAccessFor(null)} />
      ) : null}
      {shown !== null ? <PasswordShownDialog shown={shown} onClose={() => setShown(null)} /> : null}
    </div>
  );
}

function permissionText(assignment: { attendance: boolean; marks: boolean }): string {
  const parts = ['View'];
  if (assignment.attendance) parts.push('Attendance');
  if (assignment.marks) parts.push('Marks');
  return parts.join(', ');
}
