'use client';

import { CircleCheck, Mail } from 'lucide-react';
import { useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { fmt } from '@/lib/format';
import { sendAttendanceWarningBatch } from '@/server/actions/portal';
import { plural } from './batching';
import { SendResults } from './send-results';
import { SkippedNote } from './skipped-note';
import type { SendContext, WarningStudent } from './types';
import { useBatchSend } from './use-batch-send';
import { useSendGuard } from './use-send-guard';

export function WarningCard({ ctx, students, threshold }: { ctx: SendContext; students: WarningStudent[]; threshold: number }) {
  const names = useMemo(() => new Map(students.map((s) => [s.enrollmentId, s.name])), [students]);
  const guard = useSendGuard(ctx.remaining);
  const sender = useBatchSend((ids) => sendAttendanceWarningBatch({ courseId: ctx.courseId, enrollmentIds: ids }), names);
  const recipients = students.filter((s) => s.hasEmail).map((s) => s.enrollmentId);
  const noEmail = students.filter((s) => !s.hasEmail).map((s) => s.name);

  if (students.length === 0) {
    return (
      <Card title="Attendance warning">
        <EmptyState
          icon={<CircleCheck />}
          title="Nobody is below the limit"
          description={`Every active student is at or above ${fmt(threshold)}% attendance.`}
        />
      </Card>
    );
  }

  return (
    <Card
      title="Attendance warning"
      description={`${plural(students.length, 'active student')} below ${fmt(threshold)}% attendance.`}
    >
      <div className="flex flex-col gap-4">
        <div className="overflow-hidden rounded-lg border border-line">
          <Table containerClassName="max-h-72 overflow-y-auto">
            <THead>
              <TR>
                <TH>Student</TH>
                <TH className="text-right">Attendance</TH>
                <TH className="hidden text-right sm:table-cell">Can still miss</TH>
              </TR>
            </THead>
            <TBody>
              {students.map((s) => (
                <TR key={s.enrollmentId}>
                  <TD className="min-w-40">
                    <div className="font-medium">{s.name}</div>
                    <div className="font-mono text-[13px] text-fg-muted">{s.code}</div>
                  </TD>
                  <TD className="tnum text-right">{s.percent === null ? '-' : `${fmt(s.percent, 1)}%`}</TD>
                  <TD className="tnum hidden text-right sm:table-cell">
                    {s.canStillMiss === null ? '-' : s.canStillMiss < 0 ? 'Cannot reach it' : s.canStillMiss}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
        <SkippedNote names={noEmail} />
        {guard.notice ? (
          <p role="alert" className="text-sm text-danger">
            {guard.notice}
          </p>
        ) : null}
        <div>
          <Button
            onClick={() =>
              void guard.begin(sender, recipients, {
                title: `Email warnings to ${plural(recipients.length, 'student')}?`,
                body: 'Each student gets their attendance and how many classes they can still miss.',
                confirmLabel: 'Send warnings',
              })
            }
            disabled={!ctx.canSend || recipients.length === 0 || sender.running}
            loading={sender.running}
          >
            <Mail aria-hidden="true" />
            Send warnings to {plural(recipients.length, 'student')}
          </Button>
        </div>
        <SendResults sender={sender} />
      </div>
    </Card>
  );
}
