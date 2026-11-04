'use client';

import { Mail } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StudentMultiSelect } from '@/components/ui/student-multi-select';
import { sendInvitesBatch } from '@/server/actions/portal';
import { planRecipients, plural, type RecipientScope } from './batching';
import { SendResults } from './send-results';
import { SkippedNote } from './skipped-note';
import type { PortalStudent, SendContext } from './types';
import { useBatchSend } from './use-batch-send';
import { useSendGuard } from './use-send-guard';

const SCOPE_OPTIONS: Array<{ value: RecipientScope; label: string }> = [
  { value: 'missing', label: 'Students without a password' },
  { value: 'selected', label: 'Selected students' },
  { value: 'all', label: 'Everyone (new passwords)' },
];

export function InvitesCard({ ctx, students }: { ctx: SendContext; students: PortalStudent[] }) {
  const [scope, setScope] = useState<RecipientScope>('missing');
  const [selected, setSelected] = useState<string[]>([]);
  const runScope = useRef<RecipientScope>('missing');
  const names = useMemo(() => new Map(students.map((s) => [s.enrollmentId, s.name])), [students]);
  const plan = useMemo(() => planRecipients(students, scope, new Set(selected)), [students, scope, selected]);
  const guard = useSendGuard(ctx.remaining);
  const sender = useBatchSend(
    (ids, retry) =>
      sendInvitesBatch({ courseId: ctx.courseId, enrollmentIds: ids, onlyWithoutPassword: runScope.current === 'missing' && !retry }),
    names,
  );

  const withoutPassword = students.filter((s) => !s.hasPassword).length;
  const count = plan.recipients.length;

  async function send() {
    runScope.current = scope;
    await guard.begin(sender, plan.recipients, {
      title: `Send logins to ${plural(count, 'student')}?`,
      body:
        scope === 'all'
          ? 'Everyone gets a new password. Old passwords stop working and students are signed out.'
          : 'Each student gets a new password by email. Any older password stops working.',
      confirmLabel: 'Send logins',
    });
  }

  return (
    <Card
      title="Send portal logins"
      description={`${plural(withoutPassword, 'student')} ${withoutPassword === 1 ? 'has' : 'have'} no password yet.`}
    >
      <div className="flex flex-col gap-4">
        <SegmentedControl<RecipientScope> aria-label="Who gets a login" value={scope} onChange={setScope} options={SCOPE_OPTIONS} />
        {scope === 'selected' ? (
          <StudentMultiSelect
            options={students.map((s) => ({ id: s.enrollmentId, code: s.code, name: s.name }))}
            value={selected}
            onChange={setSelected}
          />
        ) : null}
        {scope === 'all' ? (
          <p role="note" className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
            This replaces every password in the class, including ones students already use.
          </p>
        ) : null}
        <SkippedNote names={plan.skipped.map((s) => s.name)} />
        {guard.notice ? (
          <p role="alert" className="text-sm text-danger">
            {guard.notice}
          </p>
        ) : null}
        <div>
          <Button onClick={() => void send()} disabled={!ctx.canSend || count === 0 || sender.running} loading={sender.running}>
            <Mail aria-hidden="true" />
            Send logins to {plural(count, 'student')}
          </Button>
        </div>
        <SendResults sender={sender} />
        {sender.state.phase === 'done' && sender.state.rows.some((r) => !r.ok && !r.skipped) ? (
          <p className="text-[13px] leading-5 text-fg-muted">
            A student whose email failed has a new password that was not delivered. Retry, or download login sheets from Students.
          </p>
        ) : null}
      </div>
    </Card>
  );
}
