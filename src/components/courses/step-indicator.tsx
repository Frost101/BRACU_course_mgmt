import { Check } from 'lucide-react';
import { cn } from '@/components/ui/cn';

export type Step = { key: string; label: string };

/** Numbered steps joined by lines. Purely visual state: the wizard owns which step is current. */
export function StepIndicator({ steps, current }: { steps: readonly Step[]; current: number }) {
  return (
    <ol aria-label="Progress" className="flex items-center">
      {steps.map((step, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li
            key={step.key}
            aria-current={active ? 'step' : undefined}
            className={cn('flex items-center', index < steps.length - 1 ? 'flex-1' : '')}
          >
            <span className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className={cn(
                  'tnum flex size-7 shrink-0 items-center justify-center rounded-full border text-[13px] font-semibold transition-colors duration-150 ease-out',
                  done && 'border-accent-strong bg-accent-strong text-on-accent',
                  active && 'border-primary bg-primary text-on-primary',
                  !done && !active && 'border-line-strong bg-surface text-fg-muted',
                )}
              >
                {done ? <Check className="size-4" /> : index + 1}
              </span>
              <span className={cn('text-sm font-medium', active ? 'text-fg' : 'text-fg-muted')}>
                <span className="sr-only">{done ? 'Done: ' : active ? 'Current step: ' : 'Next: '}</span>
                {step.label}
              </span>
            </span>
            {index < steps.length - 1 ? (
              <span aria-hidden="true" className={cn('mx-3 h-px min-w-4 flex-1', done ? 'bg-accent' : 'bg-line-strong')} />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
