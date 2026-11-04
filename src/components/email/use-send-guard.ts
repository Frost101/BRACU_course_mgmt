'use client';

import { useCallback, useState } from 'react';
import { useConfirm, type ConfirmOptions } from '@/components/ui/confirm';
import { budgetProblem } from './batching';
import type { Sender } from './use-batch-send';

/**
 * The steps before a send: refuse a run larger than the daily budget, ask the teacher to confirm,
 * run an optional step (publishing an item) and only then start.
 */
export function useSendGuard(remaining: number) {
  const confirm = useConfirm();
  const [notice, setNotice] = useState<string | null>(null);

  const begin = useCallback(
    async (sender: Sender, ids: string[], options: ConfirmOptions, before?: () => Promise<boolean>) => {
      const problem = budgetProblem(ids.length, remaining);
      setNotice(problem);
      if (problem !== null || ids.length === 0) return;
      if (!(await confirm(options))) return;
      if (before && !(await before())) return;
      await sender.start(ids);
    },
    [confirm, remaining],
  );

  return { notice, begin };
}
