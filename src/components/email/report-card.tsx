'use client';

import { Mail } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StudentMultiSelect } from '@/components/ui/student-multi-select';
import { sendReportBatch } from '@/server/actions/portal';
import { planRecipients, plural } from './batching';
import { SendResults } from './send-results';
import { SkippedNote } from './skipped-note';
import type { PortalStudent, SendContext } from './types';
import { useBatchSend } from './use-batch-send';
import { useSendGuard } from './use-send-guard';

type Scope = 'all' | 'selected';

export function ReportCard({ ctx, students }: { ctx: SendContext; students: PortalStudent[] }) {
  const [scope, setScope] = useState<Scope>('all');
  const [selected, setSelected] = useState<string[]>([]);
  const names = useMemo(() => new Map(students.map((s) => [s.enrollmentId, s.name])), [students]);
  const plan = useMemo(() => planRecipients(students, scope, new Set(selected)), [students, scope, selected]);
  const guard = useSendGuard(ctx.remaining);
  const sender = useBatchSend((ids) => sendReportBatch({ courseId: ctx.courseId, enrollmentIds: ids }), names);
  const count = plan.recipients.length;

  return (
    <Card
      title="Email full report"
      description="Attendance and every published mark, only what the student can see in the portal."
    >
      <div className="flex flex-col gap-4">
        <SegmentedControl<Scope>
          aria-label="Who gets a report"
          value={scope}
          onChange={setScope}
          options={[
            { value: 'all', label: 'All active students' },
            { value: 'selected', label: 'Selected students' },
          ]}
        />
        {scope === 'selected' ? (
          <StudentMultiSelect
            options={students.map((s) => ({ id: s.enrollmentId, code: s.code, name: s.name }))}
            value={selected}
            onChange={setSelected}
          />
        ) : null}
        <SkippedNote names={plan.skipped.map((s) => s.name)} />
        {guard.notice ? (
          <p role="alert" className="text-sm text-danger">
            {guard.notice}
          </p>
        ) : null}
        <div>
          <Button
            onClick={() =>
              void guard.begin(sender, plan.recipients, {
                title: `Email reports to ${plural(count, 'student')}?`,
                body: 'Each student gets their attendance summary and published marks.',
                confirmLabel: 'Send reports',
              })
            }
            disabled={!ctx.canSend || count === 0 || sender.running}
            loading={sender.running}
          >
            <Mail aria-hidden="true" />
            Send reports to {plural(count, 'student')}
          </Button>
        </div>
        <SendResults sender={sender} />
      </div>
    </Card>
  );
}
