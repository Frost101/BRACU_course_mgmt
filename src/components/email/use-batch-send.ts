'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState } from 'react';
import { useAction } from '@/components/ui/use-action';
import type { ActionResult } from '@/lib/result';
import type { SendBatchData, SendRow } from '@/lib/validation/portal';
import { chunk, mergeRows, retryIds, unsentRows } from './batching';

/** Sends one batch (at most 8 enrollment ids). `retry` is true when re-sending failures. */
export type BatchRunner = (ids: string[], retry: boolean) => Promise<ActionResult<SendBatchData>>;

export type SendState = {
  phase: 'idle' | 'running' | 'done';
  rows: SendRow[];
  total: number;
  processed: number;
  /** Why the run ended early, or null. */
  stopped: string | null;
};

const IDLE: SendState = { phase: 'idle', rows: [], total: 0, processed: 0, stopped: null };

/**
 * Drives a send from the browser: batches of 8 ids, one action call each, progress, a stop button and
 * a retry for failed recipients. Refreshes the page at the end so the budget and the log update.
 */
export function useBatchSend(runner: BatchRunner, names: ReadonlyMap<string, string>) {
  const router = useRouter();
  const [state, setState] = useState<SendState>(IDLE);
  const stopRequested = useRef(false);
  const rowsRef = useRef<SendRow[]>([]);
  const action = useAction((input: { ids: string[]; retry: boolean }) => runner(input.ids, input.retry));

  const execute = useCallback(
    async (ids: string[], retry: boolean, base: SendRow[]) => {
      stopRequested.current = false;
      let rows = base;
      let processed = 0;
      let stopped: string | null = null;
      const parts = chunk(ids);
      setState({ phase: 'running', rows, total: ids.length, processed, stopped });
      for (const [index, part] of parts.entries()) {
        const rest = parts.slice(index).flat();
        if (stopRequested.current) {
          stopped = 'Stopped before the end.';
          rows = mergeRows(rows, unsentRows(rest, names, 'Not sent.'));
          break;
        }
        const result = await action.run({ ids: part, retry });
        if (!result.ok) {
          stopped = result.error;
          rows = mergeRows(rows, unsentRows(rest, names, result.error));
          break;
        }
        rows = mergeRows(rows, result.data.results);
        processed += part.length;
        setState({ phase: 'running', rows, total: ids.length, processed, stopped });
      }
      rowsRef.current = rows;
      setState({ phase: 'done', rows, total: ids.length, processed, stopped });
      router.refresh();
    },
    [action, names, router],
  );

  const start = useCallback((ids: string[]) => execute(ids, false, []), [execute]);
  const retry = useCallback(() => execute(retryIds(rowsRef.current), true, rowsRef.current), [execute]);
  const stop = useCallback(() => {
    stopRequested.current = true;
  }, []);
  const clear = useCallback(() => {
    rowsRef.current = [];
    setState(IDLE);
  }, []);

  return { state, running: state.phase === 'running', start, retry, stop, clear };
}

export type Sender = ReturnType<typeof useBatchSend>;
