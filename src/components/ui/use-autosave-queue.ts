'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  createSaveQueue,
  type QueueSnapshot,
  type SaveEntry,
  type SaveOutcome,
  type SaveQueue,
  type SaveStatusValue,
} from './save-queue';

export type AutosaveOptions<V> = {
  /** Gets every changed cell since the last request. Return `{ ok: false }` or throw to retry. An ActionResult fits. */
  save: (batch: Array<SaveEntry<V>>) => Promise<SaveOutcome>;
  delayMs: number;
  /** localStorage key that keeps unsent edits across a reload. Values must be JSON. */
  storageKey?: string;
  /** Checks values read back from storage. Recommended whenever storageKey is set. */
  isValue?: (raw: unknown) => raw is V;
};

export type Autosave<V> = {
  set: (key: string, value: V) => void;
  flush: () => Promise<void>;
  retry: () => Promise<void>;
  status: SaveStatusValue;
  /** Number of edited keys not yet confirmed by the server. */
  pendingCount: number;
  /**
   * Unsent edits found in storage on mount (empty on the first render). They are already queued
   * to be sent, so the caller only needs to show them in its own state.
   */
  restored: Array<SaveEntry<V>>;
};

const SERVER_SNAPSHOT: QueueSnapshot = { status: 'idle', pendingCount: 0 };

export function useAutosaveQueue<V>({ save, delayMs, storageKey, isValue }: AutosaveOptions<V>): Autosave<V> {
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });

  const queueRef = useRef<SaveQueue<V> | null>(null);
  if (queueRef.current === null) {
    queueRef.current = createSaveQueue<V>({
      save: (batch) => saveRef.current(batch),
      delayMs,
      storageKey,
      isValue,
    });
  }
  const queue = queueRef.current;

  const { status, pendingCount } = useSyncExternalStore(queue.subscribe, queue.getSnapshot, () => SERVER_SNAPSHOT);
  const [restored, setRestored] = useState<Array<SaveEntry<V>>>([]);

  useEffect(() => {
    // Strict Mode runs this twice. The second call finds nothing new, so it must not clear the first result.
    const found = queue.restore();
    if (found.length > 0) setRestored(found);
    // Sending what is left when the page is left or the component goes away.
    return () => {
      void queue.flush();
    };
  }, [queue]);

  const unsaved = pendingCount > 0;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Some browsers only show the prompt when returnValue is set.
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  useEffect(() => {
    const flushWhenHidden = () => {
      if (document.visibilityState === 'hidden') void queue.flush();
    };
    document.addEventListener('visibilitychange', flushWhenHidden);
    window.addEventListener('pagehide', flushWhenHidden);
    return () => {
      document.removeEventListener('visibilitychange', flushWhenHidden);
      window.removeEventListener('pagehide', flushWhenHidden);
    };
  }, [queue]);

  const set = useCallback((key: string, value: V) => queue.set(key, value), [queue]);
  const flush = useCallback(() => queue.flush(), [queue]);
  const retry = useCallback(() => queue.retry(), [queue]);

  return { set, flush, retry, status, pendingCount, restored };
}
