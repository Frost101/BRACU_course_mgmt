'use client';

import { ListChecks, Mail } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Select } from '@/components/ui/select';
import { StudentMultiSelect } from '@/components/ui/student-multi-select';
import { useAction } from '@/components/ui/use-action';
import { routes } from '@/lib/routes';
import { publishItemForEmail, publishItemsForEmail, sendComponentMarksBatch, sendMarksBatch } from '@/server/actions/portal';
import { planRecipients, plural } from './batching';
import { hasEveryMark, nameList, resolveTarget, targetValue } from './marks-target';
import { SendResults } from './send-results';
import { SkippedNote } from './skipped-note';
import type { EmailComponentOption, EmailItemOption, PortalStudent, SendContext } from './types';
import { useBatchSend } from './use-batch-send';
import { useSendGuard } from './use-send-guard';

type Scope = 'all' | 'selected';
type RunTarget = { kind: 'item' | 'component'; id: string };

function Num({ children }: { children: ReactNode }) {
  return <span className="tnum font-medium text-fg">{children}</span>;
}

export function MarksCard({
  ctx,
  components,
  items,
  students,
  initialTarget,
}: {
  ctx: SendContext;
  components: EmailComponentOption[];
  items: EmailItemOption[];
  students: PortalStudent[];
  /** A picker value from marks-target, or null for the first choice. */
  initialTarget: string | null;
}) {
  const first = components[0];
  const [value, setValue] = useState<string>(initialTarget ?? (first ? targetValue('component', first.id) : ''));
  const [publishedNow, setPublishedNow] = useState<ReadonlySet<string>>(new Set());
  const [scope, setScope] = useState<Scope>('all');
  const [selected, setSelected] = useState<string[]>([]);
  // What the current run sends. Fixed when it starts, so changing the picker mid-run changes nothing.
  const runTarget = useRef<RunTarget>({ kind: 'item', id: '' });
  const publishOne = useAction(publishItemForEmail);
  const publishMany = useAction(publishItemsForEmail);
  const names = useMemo(() => new Map(students.map((s) => [s.enrollmentId, s.name])), [students]);
  const plan = useMemo(() => planRecipients(students, scope, new Set(selected)), [students, scope, selected]);
  const guard = useSendGuard(ctx.remaining);
  const sender = useBatchSend((ids) => {
    const run = runTarget.current;
    return run.kind === 'component'
      ? sendComponentMarksBatch({ courseId: ctx.courseId, componentId: run.id, enrollmentIds: ids })
      : sendMarksBatch({ courseId: ctx.courseId, itemId: run.id, enrollmentIds: ids });
  }, names);

  const target = useMemo(() => resolveTarget(value, components, items, publishedNow), [value, components, items, publishedNow]);
  const complete = useMemo(() => (target === null ? () => false : hasEveryMark(target)), [target]);
  const count = plan.recipients.length;
  const allWith = students.filter((s) => complete(s.enrollmentId)).length;
  const allWithout = students.length - allWith;
  const withMark = plan.recipients.filter(complete).length;
  const withoutMark = count - withMark;
  const firstId = plan.recipients[0];
  const who = count === 1 && firstId !== undefined ? (names.get(firstId) ?? '1 student') : plural(count, 'student');
  const empty = target === null || (target.kind === 'component' && target.included.length === 0);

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

  async function sendItem(item: EmailItemOption, published: boolean) {
    runTarget.current = { kind: 'item', id: item.id };
    await guard.begin(
      sender,
      plan.recipients,
      published
        ? {
            title: `Email ${item.name} marks to ${who}?`,
            body:
              withoutMark === 0
                ? `${plural(withMark, 'student')} will see a mark.`
                : `${plural(withMark, 'student')} will see a mark. ${withoutMark} will see Not entered.`,
            confirmLabel: 'Send marks',
          }
        : {
            title: `Publish ${item.name} and send marks?`,
            body: `${item.name} is not published yet. Publishing shows it in the student portal. ${plural(allWithout, 'student')} ${allWithout === 1 ? 'has' : 'have'} no mark and will see Not entered, which counts as 0.`,
            confirmLabel: 'Publish and send',
          },
      published
        ? undefined
        : async () => {
            const result = await publishOne.run({ courseId: ctx.courseId, itemId: item.id });
            if (result.ok) setPublishedNow((current) => new Set(current).add(item.id));
            return result.ok;
          },
    );
  }

  async function sendComponent(component: EmailComponentOption, included: EmailItemOption[], toPublish: EmailItemOption[]) {
    runTarget.current = { kind: 'component', id: component.id };
    const one = toPublish.length === 1;
    const body = [
      toPublish.length > 0
        ? `${nameList(toPublish.map((i) => i.name))} ${one ? 'is' : 'are'} not published yet. Publishing shows ${one ? 'it' : 'them'} in the student portal.`
        : '',
      `Each email lists ${nameList(included.map((i) => i.name))}, then the total and weighted score.`,
      withoutMark > 0 ? `${plural(withoutMark, 'student')} will see Not entered for some items.` : '',
    ];
    await guard.begin(
      sender,
      plan.recipients,
      {
        title: toPublish.length > 0 ? `Publish and email ${component.name} marks to ${who}?` : `Email ${component.name} marks to ${who}?`,
        body: body.filter((part) => part !== '').join(' '),
        confirmLabel: toPublish.length > 0 ? 'Publish and send' : 'Send marks',
      },
      toPublish.length === 0
        ? undefined
        : async () => {
            const ids = toPublish.map((i) => i.id);
            const result = await publishMany.run({ courseId: ctx.courseId, itemIds: ids });
            if (result.ok) setPublishedNow((current) => new Set([...current, ...ids]));
            return result.ok;
          },
    );
  }

  function send() {
    if (target === null) return;
    if (target.kind === 'item') void sendItem(target.item, target.published);
    else if (target.included.length > 0) void sendComponent(target.component, target.included, target.toPublish);
  }

  const counts =
    scope === 'all' ? (
      <>
        <Num>{allWith}</Num> of <Num>{students.length}</Num> active students have {target?.kind === 'component' ? 'every mark' : 'a mark'}.
        {allWithout > 0 ? (
          <>
            {' '}
            <Num>{allWithout}</Num> will see Not entered{target?.kind === 'component' ? ' for some items' : ''}.
          </>
        ) : null}
      </>
    ) : (
      <>
        <Num>{withMark}</Num> of <Num>{count}</Num> selected {count === 1 ? 'has' : 'have'} {target?.kind === 'component' ? 'every mark' : 'a mark'}.
        {withoutMark > 0 ? (
          <>
            {' '}
            <Num>{withoutMark}</Num> will see Not entered{target?.kind === 'component' ? ' for some items' : ''}.
          </>
        ) : null}
      </>
    );

  return (
    <Card title="Email marks" description="One email per student, for a whole component or one item.">
      <div className="flex flex-col gap-4">
        <Field label="What to send">
          <Select value={value} onChange={(event) => setValue(event.target.value)}>
            {components.map((component) => (
              <optgroup key={component.id} label={component.name}>
                <option value={targetValue('component', component.id)}>{component.name}: all items, total and weighted</option>
                {items
                  .filter((option) => option.componentId === component.id)
                  .map((option) => (
                    <option key={option.id} value={targetValue('item', option.id)}>
                      {component.name}: {option.name}
                      {option.published || publishedNow.has(option.id) ? '' : ' (unpublished)'}
                    </option>
                  ))}
              </optgroup>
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
        {target?.kind === 'component' ? (
          <p className="text-sm text-fg-muted">
            {target.included.length === 0 ? (
              `No item of ${target.component.name} has marks yet.`
            ) : (
              <>
                Each email lists {nameList(target.included.map((i) => i.name))}, then the total and weighted score.
                {scope === 'all' || count > 0 ? <> {counts}</> : null}
              </>
            )}
            {target.toPublish.length > 0
              ? ` ${nameList(target.toPublish.map((i) => i.name))} ${target.toPublish.length === 1 ? 'is' : 'are'} unpublished. Sending publishes ${target.toPublish.length === 1 ? 'it' : 'them'} first.`
              : ''}
            {target.leftOut.length > 0
              ? ` ${nameList(target.leftOut.map((i) => i.name))} ${target.leftOut.length === 1 ? 'has' : 'have'} no marks yet and ${target.leftOut.length === 1 ? 'is' : 'are'} left out.`
              : ''}
          </p>
        ) : null}
        {target?.kind === 'item' && (scope === 'all' || count > 0) ? (
          <p className="text-sm text-fg-muted">
            {counts}
            {target.published ? '' : ' This item is unpublished. Sending publishes it first.'}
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
            onClick={send}
            disabled={!ctx.canSend || count === 0 || empty || sender.running}
            loading={sender.running || publishOne.pending || publishMany.pending}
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
