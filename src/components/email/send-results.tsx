'use client';

import { Check, CircleAlert, Minus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ProgressBar } from '@/components/ui/progress-bar';
import { retryIds, summarize } from './batching';
import type { Sender } from './use-batch-send';

/** Progress while a send runs, then the result for every recipient with a retry for the failures. */
export function SendResults({ sender }: { sender: Sender }) {
  const { state } = sender;
  if (state.phase === 'idle') return null;

  const summary = summarize(state.rows);
  const retryable = retryIds(state.rows).length;

  if (state.phase === 'running') {
    return (
      <div className="flex flex-col gap-2 rounded-xl border border-line bg-canvas-subtle p-4" role="status">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-medium text-fg">
            Sending, {state.processed} of {state.total} done
          </span>
          <Button size="sm" variant="ghost" onClick={sender.stop}>
            Stop
          </Button>
        </div>
        <ProgressBar value={state.processed} max={Math.max(state.total, 1)} label="Emails sent" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-canvas-subtle p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="accent" dot>
          {summary.sent} sent
        </Badge>
        {summary.failed > 0 ? (
          <Badge tone="danger" dot>
            {summary.failed} failed
          </Badge>
        ) : null}
        {summary.skipped > 0 ? <Badge tone="neutral">{summary.skipped} skipped</Badge> : null}
        <span className="flex-1" />
        {retryable > 0 ? (
          <Button size="sm" variant="secondary" onClick={() => void sender.retry()}>
            Retry failed ({retryable})
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" onClick={sender.clear}>
          Clear
        </Button>
      </div>
      {state.stopped ? (
        <p role="alert" className="text-sm text-danger">
          {state.stopped}
        </p>
      ) : null}
      <ul className="max-h-64 divide-y divide-line overflow-y-auto rounded-lg border border-line bg-surface text-sm">
        {state.rows.map((row) => (
          <li key={row.enrollmentId} className="flex items-start gap-3 px-3 py-2">
            <span aria-hidden="true" className="mt-0.5">
              {row.ok ? (
                <Check className="size-4 text-accent" />
              ) : row.skipped ? (
                <Minus className="size-4 text-fg-faint" />
              ) : (
                <CircleAlert className="size-4 text-danger" />
              )}
            </span>
            <span className="min-w-0 flex-1 text-fg">{row.name || 'Unknown student'}</span>
            <span className={row.ok ? 'text-fg-muted' : row.skipped ? 'text-fg-muted' : 'text-danger'}>
              {row.ok ? 'Sent' : (row.error ?? 'Failed')}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
