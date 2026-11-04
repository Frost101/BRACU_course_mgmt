'use client';

import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useConfirm } from '@/components/ui/confirm';
import { Menu } from '@/components/ui/menu';
import { useAction } from '@/components/ui/use-action';
import { fmt } from '@/lib/format';
import { deleteComponent, moveComponent, setComponentPublished } from '@/server/actions/assessments';
import { ComponentDialog } from './component-dialog';
import { ItemDialog } from './item-dialog';
import { ItemsTable } from './items-table';
import { bestNWarning, bonusAllowed, ruleSummary } from './rules';
import type { ComponentCardData } from './types';

type Props = {
  courseId: string;
  component: ComponentCardData;
  isFirst: boolean;
  isLast: boolean;
  readOnly: boolean;
  activeStudentCount: number;
};

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function ComponentCard({ courseId, component, isFirst, isLast, readOnly, activeStudentCount }: Props) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);

  const move = useAction(moveComponent);
  const publishAll = useAction(setComponentPublished);
  const remove = useAction(deleteComponent);

  const regular = component.items.filter((item) => item.kind === 'regular');
  const warning = bestNWarning(component, regular.length);
  const markCount = component.items.reduce((sum, item) => sum + item.markCount, 0);
  const anyPublished = component.items.some((item) => item.published);
  const anyDraft = component.items.some((item) => !item.published);

  async function onPublishAll() {
    const gaps = component.items.filter((item) => !item.published && item.missingCount > 0);
    if (gaps.length > 0) {
      const ok = await confirm({
        title: `Publish all items in ${component.name}?`,
        body: (
          <div className="flex flex-col gap-2">
            <p>
              Some of the {plural(activeStudentCount, 'active student', 'active students')} have no mark yet. They will
              see 0.
            </p>
            <ul className="list-disc pl-5 text-sm">
              {gaps.map((item) => (
                <li key={item.id}>
                  {item.name}: {plural(item.missingCount, 'student', 'students')} without a mark
                </li>
              ))}
            </ul>
          </div>
        ),
        confirmLabel: 'Publish all',
      });
      if (!ok) return;
    }
    void publishAll.run({ courseId, componentId: component.id, published: true });
  }

  async function onDelete() {
    const parts = [plural(component.items.length, 'item', 'items'), plural(markCount, 'mark', 'marks')];
    const ok = await confirm({
      title: `Delete ${component.name}?`,
      body: (
        <p>
          {component.items.length === 0 ? 'This component has no items.' : `This deletes ${parts.join(' and ')}.`}
          {component.bonusEntryCount > 0
            ? ` ${plural(component.bonusEntryCount, 'bonus entry', 'bonus entries')} will move to the course total.`
            : ''}{' '}
          You cannot undo this.
        </p>
      ),
      confirmLabel: 'Delete component',
      tone: 'danger',
    });
    if (ok) void remove.run({ courseId, componentId: component.id });
  }

  const menu = (
    <Menu
      label={`Actions for ${component.name}`}
      items={[
        { label: 'Edit', icon: <Pencil aria-hidden="true" />, onSelect: () => setEditing(true) },
        {
          label: 'Move up',
          icon: <ArrowUp aria-hidden="true" />,
          disabled: isFirst,
          onSelect: () => void move.run({ courseId, componentId: component.id, direction: 'up' }),
        },
        {
          label: 'Move down',
          icon: <ArrowDown aria-hidden="true" />,
          disabled: isLast,
          onSelect: () => void move.run({ courseId, componentId: component.id, direction: 'down' }),
        },
        {
          label: 'Publish all',
          icon: <Eye aria-hidden="true" />,
          disabled: !anyDraft,
          onSelect: () => void onPublishAll(),
        },
        {
          label: 'Unpublish all',
          icon: <EyeOff aria-hidden="true" />,
          disabled: !anyPublished,
          onSelect: () => void publishAll.run({ courseId, componentId: component.id, published: false }),
        },
        { label: 'Delete', icon: <Trash2 aria-hidden="true" />, tone: 'danger', onSelect: () => void onDelete() },
      ]}
    />
  );

  return (
    <>
      <Card
        title={component.name}
        description={ruleSummary(component, regular.length)}
        padding="none"
        headingAs="h2"
        actions={
          <>
            <Badge tone="primary">Weight {fmt(component.weight)}</Badge>
            {readOnly ? null : menu}
          </>
        }
        footer={
          readOnly ? undefined : (
            <Button variant="secondary" size="sm" onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" />
              Add item
            </Button>
          )
        }
      >
        {warning ? (
          <p className="flex items-start gap-2 border-b border-line bg-warning-soft px-4 py-2.5 text-[13px] leading-5 text-warning sm:px-5">
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {warning}
          </p>
        ) : null}
        {component.items.length === 0 ? (
          <p className="px-4 py-6 text-sm text-fg-muted sm:px-5">No items yet. Add the first one below.</p>
        ) : (
          <ItemsTable
            courseId={courseId}
            component={component}
            readOnly={readOnly}
            activeStudentCount={activeStudentCount}
          />
        )}
      </Card>
      {editing ? (
        <ComponentDialog
          courseId={courseId}
          componentId={component.id}
          initial={{
            name: component.name,
            weight: component.weight,
            aggregation: component.aggregation,
            bestN: component.bestN,
            capAtWeight: component.capAtWeight,
            decimals: component.decimals,
          }}
          onClose={() => setEditing(false)}
        />
      ) : null}
      {adding ? (
        <ItemDialog
          courseId={courseId}
          componentId={component.id}
          componentName={component.name}
          bonusAllowed={bonusAllowed(component.aggregation, regular.length)}
          onClose={() => setAdding(false)}
        />
      ) : null}
    </>
  );
}
