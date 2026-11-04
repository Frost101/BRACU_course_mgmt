/**
 * Framework-free autosave queue. Edits are coalesced by key, sent as one batch after a quiet period,
 * one request at a time. Failed batches retry after 1 s, 2 s and 4 s, then the queue reports an error
 * until retry() is called. Unsent edits are mirrored to storage so a reload does not lose them.
 */

export type SaveEntry<V> = { key: string; value: V };
export type SaveOutcome = { ok: boolean };
export type SaveStatusValue = 'idle' | 'saving' | 'saved' | 'error';
export type QueueSnapshot = { status: SaveStatusValue; pendingCount: number };

export type QueueTimers = {
  setTimeout: (callback: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
};

export type QueueStorage = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

export type SaveQueueOptions<V> = {
  /** Resolve with ok false, or throw, to have the batch retried. */
  save: (batch: SaveEntry<V>[]) => Promise<SaveOutcome>;
  delayMs: number;
  storageKey?: string;
  storage?: QueueStorage | null;
  timers?: QueueTimers;
  retryDelaysMs?: readonly number[];
  /** Checks a value read back from storage. Without it every stored value is trusted. */
  isValue?: (raw: unknown) => raw is V;
};

export type SaveQueue<V> = {
  set: (key: string, value: V) => void;
  /** Sends everything now. Resolves when nothing is waiting or in flight, or when saving gave up. */
  flush: () => Promise<void>;
  /** After an error: tries again from the first delay. */
  retry: () => Promise<void>;
  /** Loads unsent edits from storage into the queue and returns them. Call once on mount. */
  restore: () => SaveEntry<V>[];
  getSnapshot: () => QueueSnapshot;
  subscribe: (listener: () => void) => () => void;
};

export const DEFAULT_RETRY_DELAYS_MS: readonly number[] = [1000, 2000, 4000];

// Looked up at call time so test fake timers installed after import still apply.
const globalTimers: QueueTimers = {
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof globalThis.setTimeout>),
};

function defaultStorage(): QueueStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function isStoredEntry(raw: unknown): raw is { key: string; value: unknown } {
  return typeof raw === 'object' && raw !== null && 'key' in raw && typeof raw.key === 'string' && 'value' in raw;
}

export function createSaveQueue<V>(options: SaveQueueOptions<V>): SaveQueue<V> {
  const timers = options.timers ?? globalTimers;
  const storage = options.storage === undefined ? defaultStorage() : options.storage;
  const retryDelays = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;

  const waiting = new Map<string, V>();
  let inFlight: SaveEntry<V>[] | null = null;
  let attempt = 0;
  let debounceTimer: unknown = null;
  let retryTimer: unknown = null;
  let status: SaveStatusValue = 'idle';
  let snapshot: QueueSnapshot = { status, pendingCount: 0 };
  const listeners = new Set<() => void>();
  let drainWaiters: Array<() => void> = [];

  function unsavedKeys(): Set<string> {
    const keys = new Set(waiting.keys());
    for (const entry of inFlight ?? []) keys.add(entry.key);
    return keys;
  }

  function publish(): void {
    const next: QueueSnapshot = { status, pendingCount: unsavedKeys().size };
    if (next.status === snapshot.status && next.pendingCount === snapshot.pendingCount) return;
    snapshot = next;
    for (const listener of [...listeners]) listener();
  }

  function persist(): void {
    if (!options.storageKey || !storage) return;
    const merged = new Map<string, V>();
    for (const entry of inFlight ?? []) merged.set(entry.key, entry.value);
    for (const [key, value] of waiting) merged.set(key, value);
    try {
      if (merged.size === 0) storage.removeItem(options.storageKey);
      else storage.setItem(options.storageKey, JSON.stringify([...merged].map(([key, value]) => ({ key, value }))));
    } catch {
      // Storage can be full or blocked. Saving to the server still works.
    }
  }

  function settleIfDrained(): void {
    const idle = inFlight === null && retryTimer === null && (waiting.size === 0 || status === 'error');
    if (!idle) return;
    const waiters = drainWaiters;
    drainWaiters = [];
    for (const resolve of waiters) resolve();
  }

  function clearTimer(handle: unknown): null {
    if (handle !== null) timers.clearTimeout(handle);
    return null;
  }

  function scheduleRetryOrFail(): void {
    const delay = retryDelays[attempt];
    const batch = inFlight;
    if (delay !== undefined) {
      attempt += 1;
      retryTimer = timers.setTimeout(() => {
        retryTimer = null;
        void send();
      }, delay);
      return;
    }
    // Out of retries: put the batch back, without overriding newer edits to the same key.
    for (const entry of batch ?? []) if (!waiting.has(entry.key)) waiting.set(entry.key, entry.value);
    inFlight = null;
    status = 'error';
    persist();
    publish();
    settleIfDrained();
  }

  async function send(): Promise<void> {
    const batch = inFlight;
    if (!batch) return;
    let succeeded = false;
    try {
      succeeded = (await options.save(batch)).ok;
    } catch {
      succeeded = false;
    }
    if (!succeeded) {
      scheduleRetryOrFail();
      return;
    }
    inFlight = null;
    attempt = 0;
    persist();
    if (waiting.size > 0) {
      status = 'saving';
      // The debounce timer may still be running for newer edits. If it already fired, send them now.
      if (debounceTimer === null) startNextBatch();
    } else {
      status = 'saved';
    }
    publish();
    settleIfDrained();
  }

  function startNextBatch(): void {
    if (inFlight || waiting.size === 0) return;
    inFlight = [...waiting].map(([key, value]) => ({ key, value }));
    waiting.clear();
    attempt = 0;
    status = 'saving';
    publish();
    void send();
  }

  function scheduleFlush(): void {
    debounceTimer = clearTimer(debounceTimer);
    debounceTimer = timers.setTimeout(() => {
      debounceTimer = null;
      startNextBatch();
    }, options.delayMs);
  }

  function flush(): Promise<void> {
    debounceTimer = clearTimer(debounceTimer);
    if (retryTimer !== null) {
      // Do not wait out the backoff when the caller asked to send now (for example the tab is hiding).
      retryTimer = clearTimer(retryTimer);
      void send();
    } else {
      startNextBatch();
    }
    return new Promise<void>((resolve) => {
      drainWaiters.push(resolve);
      settleIfDrained();
    });
  }

  return {
    set(key, value) {
      waiting.set(key, value);
      status = 'saving';
      persist();
      publish();
      scheduleFlush();
    },
    flush,
    // After an error the failed edits are back in `waiting`, so sending again is just a flush.
    retry: flush,
    restore() {
      if (!options.storageKey || !storage) return [];
      let raw: unknown;
      try {
        const text = storage.getItem(options.storageKey);
        raw = text === null ? null : JSON.parse(text);
      } catch {
        return [];
      }
      if (!Array.isArray(raw)) return [];
      const items: unknown[] = raw;
      const restored: SaveEntry<V>[] = [];
      for (const item of items) {
        if (!isStoredEntry(item)) continue;
        const { key, value } = item;
        // Without a guard the stored value is trusted: it was written by this same queue.
        const typed = options.isValue ? (options.isValue(value) ? value : undefined) : (value as V);
        if (typed === undefined || waiting.has(key)) continue;
        waiting.set(key, typed);
        restored.push({ key, value: typed });
      }
      if (restored.length > 0) {
        status = 'saving';
        publish();
        scheduleFlush();
      }
      return restored;
    },
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
