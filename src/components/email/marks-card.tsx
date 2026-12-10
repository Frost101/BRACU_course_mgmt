'use client';

import { ListChecks, Mail } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Select } from '@/components/ui/select';
import { StudentMultiSelect } from '@/components/ui/student-multi-select';
import { useAction } from '@/components/ui/use-action';
import { routes } from '@/lib/routes';
import { publishItemForEmail, sendMarksBatch } from '@/server/actions/portal';
import { planRecipients, plural } from './batching';
import { SendResults } from './send-results';
import { SkippedNote } from './skipped-note';
import type { EmailItemOption, PortalStudent, SendContext } from './types';
import { useBatchSend } from './use-batch-send';
import { useSendGuard } from './use-send-guard';

type Scope = 'all' | 'selected';

export function MarksCard({
  ctx,
  items,
  students,
  initialItemId,
}: {
  ctx: SendContext;
  items: EmailItemOption[];
  students: PortalStudent[];
  initialItemId: string | null;
}) {
  const [itemId, setItemId] = useState<string>(initialItemId ?? items[0]?.id ?? '');
  const [publishedNow, setPublishedNow] = useState<ReadonlySet<string>>(new Set());
  const [scope, setScope] = useState<Scope>('all');
  const [selected, setSelected] = useState<string[]>([]);
  const publish = useAction(publishItemForEmail);
  const names = useMemo(() => new Map(students.map((s) => [s.enrollmentId, s.name])), [students]);
  const plan = useMemo(() => planRecipients(students, scope, new Set(selected)), [students, scope, selected]);
  const guard = useSendGuard(ctx.remaining);
  const sender = useBatchSend((ids) => sendMarksBatch({ courseId: ctx.courseId, itemId, enrollmentIds: ids }), names);

  const item = items.find((i) => i.id === itemId);
  const marked = useMemo(() => new Set(item?.markedIds ?? []), [item]);
  const published = item !== undefined && (item.published || publishedNow.has(item.id));
  const missing = Math.max(students.length - marked.size, 0);
  const count = plan.recipients.length;
  const withMark = plan.recipients.filter((id) => marked.has(id)).length;
  const withoutMark = count - withMark;
  const firstId = plan.recipients[0];
  const who = count === 1 && firstId !== undefined ? (names.get(firstId) ?? '1 student') : plural(count, 'student');

  if (items.length === 0) {
    return (
      <Card title="Email marks">
        <EmptyState
          icon={<ListChecks />}
          title="No items yet"
          description="Add a quiz, assignment or exam in Assessments, enter marks, then email them here."
          action={
            <Link href={routes.assessments(ctx.courseId)} className="text-sm font-medium text-primary-ink hover:underline">
              Open Assessments
            </Link>
          }
        />
      </Card>
    );
  }

  async function send() {
    if (item === undefined) return;
    const target = item;
    await guard.begin(
      sender,
      plan.recipients,
      published
        ? {
            title: `Email ${target.name} marks to ${who}?`,
            body:
              withoutMark === 0
                ? `${plural(withMark, 'student')} will see a mark.`
                : `${plural(withMark, 'student')} will see a mark. ${withoutMark} will see Not entered.`,
            confirmLabel: 'Send marks',
          }
        : {
            title: `Publish ${target.name} and send marks?`,
            body: `${target.name} is not published yet. Publishing shows it in the student portal. ${plural(missing, 'student')} ${missing === 1 ? 'has' : 'have'} no mark and will see Not entered, which counts as 0.`,
            confirmLabel: 'Publish and send',
          },
      published
        ? undefined
        : async () => {
            const result = await publish.run({ courseId: ctx.courseId, itemId: target.id });
            if (result.ok) setPublishedNow((current) => new Set(current).add(target.id));
            return result.ok;
          },
    );
  }

  return (
    <Card title="Email marks" description="One email per student with their mark for one item.">
      <div className="flex flex-col gap-4">
        <Field label="Item">
          <Select value={itemId} onChange={(event) => setItemId(event.target.value)}>
            {items.map((option) => (
              <option key={option.id} value={option.id}>
                {option.componentName}: {option.name}
                {option.published || publishedNow.has(option.id) ? '' : ' (unpublished)'}
              </option>
            ))}
          </Select>
        </Field>
        <SegmentedControl<Scope>
          aria-label="Who gets marks"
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
        {item && (scope === 'all' || count > 0) ? (
          <p className="text-sm text-fg-muted">
            {scope === 'all' ? (
              <>
                <span className="tnum font-medium text-fg">{marked.size}</span> of{' '}
                <span className="tnum font-medium text-fg">{students.length}</span> active students have a mark.{' '}
                <span className="tnum font-medium text-fg">{missing}</span> {missing === 1 ? 'does' : 'do'} not and will see Not entered.
              </>
            ) : (
              <>
                <span className="tnum font-medium text-fg">{withMark}</span> of <span className="tnum font-medium text-fg">{count}</span>{' '}
                selected {count === 1 ? 'has' : 'have'} a mark.
                {withoutMark > 0 ? (
                  <>
                    {' '}
                    <span className="tnum font-medium text-fg">{withoutMark}</span> will see Not entered.
                  </>
                ) : null}
              </>
            )}
            {published ? '' : ' This item is unpublished. Sending publishes it first.'}
          </p>
        ) : null}
        <SkippedNote names={plan.skipped.map((s) => s.name)} />
        {guard.notice ? (
          <p role="alert" className="text-sm text-danger">
            {guard.notice}
          </p>
        ) : null}
        <div>
          <Button
            onClick={() => void send()}
            disabled={!ctx.canSend || count === 0 || item === undefined || sender.running}
            loading={sender.running || publish.pending}
          >
            <Mail aria-hidden="true" />
            Send marks to {plural(count, 'student')}
          </Button>
        </div>
        <SendResults sender={sender} />
      </div>
    </Card>
  );
}
