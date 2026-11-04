'use client';

import { ClipboardList, Plus } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { fmt } from '@/lib/format';
import { ComponentCard } from './component-card';
import { ComponentDialog } from './component-dialog';
import { weightTotal } from './rules';
import type { ComponentCardData } from './types';

type Props = {
  courseId: string;
  components: ComponentCardData[];
  activeStudentCount: number;
  readOnly: boolean;
};

export function AssessmentsView({ courseId, components, activeStudentCount, readOnly }: Props) {
  const [adding, setAdding] = useState(false);
  const total = weightTotal(components.map((component) => component.weight));
  const balanced = total === 100;

  const addButton = readOnly ? null : (
    <Button onClick={() => setAdding(true)}>
      <Plus aria-hidden="true" />
      Add component
    </Button>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Assessments"
        description="Components group the graded items of the course. Their weights make up the 100 marks of the total."
        actions={
          <>
            <Badge tone={balanced ? 'accent' : 'warning'} dot>
              {balanced ? 'Weights add up to 100' : `Weights add up to ${fmt(total)}, not 100`}
            </Badge>
            {addButton}
          </>
        }
      />
      {components.length === 0 ? (
        <EmptyState
          icon={<ClipboardList />}
          title="No components yet"
          description={
            readOnly
              ? 'This course has no assessments.'
              : 'Add a component such as Quiz, Midterm or Final, then add its items. Marks are entered per item.'
          }
          action={addButton}
        />
      ) : (
        <div className="flex flex-col gap-4">
          {components.map((component, index) => (
            <ComponentCard
              key={component.id}
              courseId={courseId}
              component={component}
              isFirst={index === 0}
              isLast={index === components.length - 1}
              readOnly={readOnly}
              activeStudentCount={activeStudentCount}
            />
          ))}
        </div>
      )}
      {adding ? <ComponentDialog courseId={courseId} onClose={() => setAdding(false)} /> : null}
    </div>
  );
}
