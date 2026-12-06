'use client';

import { ArrowDown, ArrowUp, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { useConfirm } from '@/components/ui/confirm';
import { Menu } from '@/components/ui/menu';
import { Switch } from '@/components/ui/switch';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { useAction } from '@/components/ui/use-action';
import { formatDateShort } from '@/lib/dates';
import { fmt } from '@/lib/format';
import { deleteItem, moveItem, setItemPublished } from '@/server/actions/assessments';
import { ItemDialog } from './item-dialog';
import { bonusAllowed } from './rules';
import type { ComponentCardData, ItemRowData } from './types';

type Props = {
  courseId: string;
  component: ComponentCardData;
  readOnly: boolean;
  activeStudentCount: number;
};

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function ItemsTable({ courseId, component, readOnly, activeStudentCount }: Props) {
  const [editing, setEditing] = useState<ItemRowData | null>(null);
  const regularCount = component.items.filter((item) => item.kind === 'regular').length;

  return (
    <>
      <Table>
        <THead>
          <TR>
            <TH>Item</TH>
            <TH className="text-right">Max</TH>
            <TH className="hidden md:table-cell">Kind</TH>
            <TH className="hidden md:table-cell">CO</TH>
            <TH className="hidden md:table-cell">Date</TH>
            <TH>Published</TH>
            {readOnly ? null : (
              <TH className="w-12">
                <span className="sr-only">Actions</span>
              </TH>
            )}
          </TR>
        </THead>
        <TBody>
          {component.items.map((item, index) => (
            <ItemRow
              key={item.id}
              courseId={courseId}
              item={item}
              isFirst={index === 0}
              isLast={index === component.items.length - 1}
              readOnly={readOnly}
              activeStudentCount={activeStudentCount}
              onEdit={() => setEditing(item)}
            />
          ))}
        </TBody>
      </Table>
      {editing ? (
        <ItemDialog
          courseId={courseId}
          componentId={component.id}
          componentName={component.name}
          bonusAllowed={bonusAllowed(
            component.aggregation,
            editing.kind === 'regular' ? regularCount - 1 : regularCount,
          )}
          item={editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}

type RowProps = {
  courseId: string;
  item: ItemRowData;
  isFirst: boolean;
  isLast: boolean;
  readOnly: boolean;
  activeStudentCount: number;
  onEdit: () => void;
};

function ItemRow({ courseId, item, isFirst, isLast, readOnly, activeStudentCount, onEdit }: RowProps) {
  const confirm = useConfirm();
  const publish = useAction(setItemPublished);
  const move = useAction(moveItem);
  const remove = useAction(deleteItem);

  async function onPublishChange(next: boolean) {
    if (next && item.missingCount > 0) {
      const ok = await confirm({
        title: `Publish ${item.name}?`,
        body: (
          <p>
            {plural(item.missingCount, 'active student has', 'active students have')} no mark yet. They will see 0.
            {activeStudentCount === 0 ? '' : ' You can add the marks later.'}
          </p>
        ),
        confirmLabel: 'Publish',
      });
      if (!ok) return;
    }
    void publish.run({ courseId, itemId: item.id, published: next });
  }

  async function onDelete() {
    const ok = await confirm({
      title: `Delete ${item.name}?`,
      body: (
        <p>
          This deletes{' '}
          {item.markCount === 0
            ? 'the item. It has no marks'
            : plural(item.markCount, 'mark', 'marks') + ' and the item'}
          . You cannot undo this.
        </p>
      ),
      confirmLabel: 'Delete item',
      tone: 'danger',
    });
    if (ok) void remove.run({ courseId, itemId: item.id });
  }

  const detail = [item.kind === 'bonus' ? 'Bonus' : null, item.coTag, item.date ? formatDateShort(item.date) : null]
    .filter(Boolean)
    .join(', ');

  return (
    <TR>
      <TD className="font-medium">
        <span className="md:whitespace-nowrap">{item.name}</span>
        {detail ? <span className="mt-0.5 block text-xs font-normal text-fg-muted md:hidden">{detail}</span> : null}
        {item.stats ? (
          <span className="tnum mt-0.5 block text-xs font-normal whitespace-nowrap text-fg-muted">
            Low {fmt(item.stats.min)} · Avg {fmt(item.stats.avg)} · High {fmt(item.stats.max)}
          </span>
        ) : null}
      </TD>
      <TD className="tnum text-right">{fmt(item.maxMarks)}</TD>
      <TD className="hidden md:table-cell">
        <Badge tone={item.kind === 'bonus' ? 'accent' : 'neutral'}>{item.kind === 'bonus' ? 'Bonus' : 'Regular'}</Badge>
      </TD>
      <TD className="hidden text-fg-muted md:table-cell">{item.coTag ?? <span className="text-fg-faint">-</span>}</TD>
      <TD className="hidden whitespace-nowrap text-fg-muted md:table-cell">
        {item.date ? formatDateShort(item.date) : <span className="text-fg-faint">-</span>}
      </TD>
      <TD>
        {readOnly ? (
          <Badge tone={item.published ? 'accent' : 'neutral'} dot>
            {item.published ? 'Published' : 'Draft'}
          </Badge>
        ) : (
          <Switch
            checked={item.published}
            onChange={(next) => void onPublishChange(next)}
            disabled={publish.pending}
            aria-label={`Published: ${item.name}`}
          />
        )}
      </TD>
      {readOnly ? null : (
        <TD className="text-right">
          <Menu
            label={`Actions for ${item.name}`}
            items={[
              { label: 'Edit', icon: <Pencil aria-hidden="true" />, onSelect: onEdit },
              {
                label: 'Move up',
                icon: <ArrowUp aria-hidden="true" />,
                disabled: isFirst,
                onSelect: () => void move.run({ courseId, itemId: item.id, direction: 'up' }),
              },
              {
                label: 'Move down',
                icon: <ArrowDown aria-hidden="true" />,
                disabled: isLast,
                onSelect: () => void move.run({ courseId, itemId: item.id, direction: 'down' }),
              },
              { label: 'Delete', icon: <Trash2 aria-hidden="true" />, tone: 'danger', onSelect: () => void onDelete() },
            ]}
          />
        </TD>
      )}
    </TR>
  );
}
