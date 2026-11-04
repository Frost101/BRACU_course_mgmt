'use client';

import { Check } from 'lucide-react';
import { cn } from './cn';
import type { SaveStatusValue } from './save-queue';
import { Spinner } from './spinner';

export type SaveStatusProps = {
  status: SaveStatusValue;
  pendingCount: number;
  onRetry: () => void;
  className?: string;
};

/** The live region stays mounted so screen readers announce each change. */
export function SaveStatus({ status, pendingCount, onRetry, className }: SaveStatusProps) {
  return (
    <span
      aria-live="polite"
      title={pendingCount > 0 ? `${pendingCount} ${pendingCount === 1 ? 'change' : 'changes'} not saved yet` : undefined}
      className={cn('inline-flex min-h-6 items-center gap-1.5 text-[13px] font-medium', className)}
    >
      {status === 'saving' ? (
        <>
          <Spinner size={14} className="text-fg-muted" />
          <span className="text-fg-muted">Saving...</span>
        </>
      ) : null}
      {status === 'saved' ? (
        <>
          <Check aria-hidden="true" className="size-3.5 text-accent" />
          <span className="text-accent-ink">Saved</span>
        </>
      ) : null}
      {status === 'error' ? (
        <>
          <span className="text-danger">Not saved.</span>
          <button
            type="button"
            onClick={onRetry}
            className="rounded-md px-1 text-primary-ink underline underline-offset-2 transition-colors duration-150 hover:text-primary"
          >
            Retry
          </button>
        </>
      ) : null}
    </span>
  );
}
