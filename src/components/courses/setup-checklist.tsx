import { Check } from 'lucide-react';
import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { buttonClasses } from '@/components/ui/button-styles';
import { cn } from '@/components/ui/cn';
import type { ChecklistStep } from './course-stats';

/** Three steps for a new course. The page hides it once every step is done. */
export function SetupChecklist({ steps }: { steps: readonly ChecklistStep[] }) {
  const done = steps.filter((step) => step.done).length;
  return (
    <Card title="Finish setting up this course" description={`${done} of ${steps.length} steps done.`} padding="none">
      <ol className="divide-y divide-line">
        {steps.map((step, index) => (
          <li key={step.key} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5 sm:px-5">
            <span
              aria-hidden="true"
              className={cn(
                'tnum flex size-7 shrink-0 items-center justify-center rounded-full border text-[13px] font-semibold',
                step.done ? 'border-accent-strong bg-accent-strong text-on-accent' : 'border-line-strong bg-surface text-fg-muted',
              )}
            >
              {step.done ? <Check className="size-4" /> : index + 1}
            </span>
            <div className="min-w-0 flex-1 basis-56">
              <p className={cn('text-sm font-medium', step.done ? 'text-fg-muted' : 'text-fg')}>
                {step.label}
                <span className="sr-only">{step.done ? ' (done)' : ' (not done)'}</span>
              </p>
              <p className="text-[13px] leading-5 text-fg-muted">{step.detail}</p>
            </div>
            {step.done ? null : (
              <Link href={step.href} className={buttonClasses('secondary', 'sm')}>
                {step.action}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </Card>
  );
}
