import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSaveQueue, type QueueStorage, type SaveEntry, type SaveOutcome } from './save-queue';

function memoryStorage(initial: Record<string, string> = {}): QueueStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

type Deferred = { batch: SaveEntry<number>[]; resolve: (outcome: SaveOutcome) => void; reject: (error: Error) => void };

/** A save function whose requests stay open until the test settles them. */
function manualSave() {
  const calls: Deferred[] = [];
  const save = (batch: SaveEntry<number>[]) =>
    new Promise<SaveOutcome>((resolve, reject) => {
      calls.push({ batch, resolve, reject });
    });
  return { calls, save };
}

async function settle(call: Deferred | undefined, outcome: SaveOutcome = { ok: true }) {
  if (!call) throw new Error('No request in flight');
  call.resolve(outcome);
  await vi.advanceTimersByTimeAsync(0);
}

const STORAGE_KEY = 'marks:test';

describe('createSaveQueue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts idle with nothing pending', () => {
    const { save } = manualSave();
    const queue = createSaveQueue<number>({ save, delayMs: 500, storage: null });
    expect(queue.getSnapshot()).toEqual({ status: 'idle', pendingCount: 0 });
  });

  it('coalesces edits to the same key and sends them once after the delay', async () => {
    const { calls, save } = manualSave();
    const queue = createSaveQueue<number>({ save, delayMs: 500, storage: null });

    queue.set('a', 1);
    await vi.advanceTimersByTimeAsync(300);
    queue.set('a', 2);
    queue.set('b', 9);
    await vi.advanceTimersByTimeAsync(499);
    expect(calls).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.batch).toEqual([
      { key: 'a', value: 2 },
      { key: 'b', value: 9 },
    ]);
    expect(queue.getSnapshot()).toEqual({ status: 'saving', pendingCount: 2 });
  });

  it('reports saved once the request succeeds', async () => {
    const { calls, save } = manualSave();
    const queue = createSaveQueue<number>({ save, delayMs: 100, storage: null });
    queue.set('a', 1);
    await vi.advanceTimersByTimeAsync(100);
    await settle(calls[0]);
    expect(queue.getSnapshot()).toEqual({ status: 'saved', pendingCount: 0 });
  });

  it('keeps one request in flight and sends edits made meanwhile as the next batch', async () => {
    const { calls, save } = manualSave();
    const queue = createSaveQueue<number>({ save, delayMs: 100, storage: null });

    queue.set('a', 1);
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toHaveLength(1);

    queue.set('a', 5);
    queue.set('c', 7);
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.batch).toEqual([{ key: 'a', value: 1 }]);
    expect(queue.getSnapshot().pendingCount).toBe(2);

    await settle(calls[0]);
    expect(calls).toHaveLength(2);
    expect(calls[1]?.batch).toEqual([
      { key: 'a', value: 5 },
      { key: 'c', value: 7 },
    ]);
    expect(queue.getSnapshot().status).toBe('saving');

    await settle(calls[1]);
    expect(queue.getSnapshot()).toEqual({ status: 'saved', pendingCount: 0 });
  });

  it('waits for the quiet period when edits arrive during a request that finishes early', async () => {
    const { calls, save } = manualSave();
    const queue = createSaveQueue<number>({ save, delayMs: 500, storage: null });
    queue.set('a', 1);
    await vi.advanceTimersByTimeAsync(500);
    queue.set('b', 2);
    await settle(calls[0]);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(500);
    expect(calls).toHaveLength(2);
  });

  it('retries after 1 s, 2 s and 4 s, then reports an error', async () => {
    const { calls, save } = manualSave();
    const queue = createSaveQueue<number>({ save, delayMs: 100, storage: null });
    queue.set('a', 1);
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toHaveLength(1);

    await settle(calls[0], { ok: false });
    await vi.advanceTimersByTimeAsync(999);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(2);

    await settle(calls[1], { ok: false });
    await vi.advanceTimersByTimeAsync(1999);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(3);

    await settle(calls[2], { ok: false });
    await vi.advanceTimersByTimeAsync(3999);
    expect(calls).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(4);
    expect(queue.getSnapshot().status).toBe('saving');

    await settle(calls[3], { ok: false });
    expect(queue.getSnapshot()).toEqual({ status: 'error', pendingCount: 1 });

    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toHaveLength(4);
  });

  it('treats a thrown error like a failed save', async () => {
    const { calls, save } = manualSave();
    const queue = createSaveQueue<number>({ save, delayMs: 100, storage: null });
    queue.set('a', 1);
    await vi.advanceTimersByTimeAsync(100);
    calls[0]?.reject(new Error('network'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toHaveLength(2);
  });

  it('succeeds on a retry and returns to saved', async () => {
    const { calls, save } = manualSave();
    const queue = createSaveQueue<number>({ save, delayMs: 100, storage: null });
    queue.set('a', 1);
    await vi.advanceTimersByTimeAsync(100);
    await settle(calls[0], { ok: false });
    await vi.advanceTimersByTimeAsync(1000);
    await settle(calls[1]);
    expect(queue.getSnapshot()).toEqual({ status: 'saved', pendingCount: 0 });
  });

  it('retry() sends the failed edits again, merged with newer ones', async () => {
    const { calls, save } = manualSave();
    const queue = createSaveQueue<number>({ save, delayMs: 100, storage: null, retryDelaysMs: [] });
    queue.set('a', 1);
    queue.set('b', 2);
    await vi.advanceTimersByTimeAsync(100);
    await settle(calls[0], { ok: false });
    expect(queue.getSnapshot()).toEqual({ status: 'error', pendingCount: 2 });

    // A newer edit to "a" must win over the failed value.
    queue.set('a', 10);
    queue.set('c', 3);
    void queue.retry();
    expect(calls).toHaveLength(2);
    expect(calls[1]?.batch).toEqual(
      expect.arrayContaining([
        { key: 'a', value: 10 },
        { key: 'b', value: 2 },
        { key: 'c', value: 3 },
      ]),
    );
    expect(calls[1]?.batch).toHaveLength(3);

    await settle(calls[1]);
    expect(queue.getSnapshot()).toEqual({ status: 'saved', pendingCount: 0 });
  });

  it('flush() sends immediately without waiting for the delay and resolves when drained', async () => {
    const { calls, save } = manualSave();
    const queue = createSaveQueue<number>({ save, delayMs: 10_000, storage: null });
    queue.set('a', 1);

    let drained = false;
    const done = queue.flush().then(() => {
      drained = true;
    });
    expect(calls).toHaveLength(1);
    expect(drained).toBe(false);

    await settle(calls[0]);
    await done;
    expect(drained).toBe(true);
  });

  it('flush() skips the retry wait', async () => {
    const { calls, save } = manualSave();
    const queue = createSaveQueue<number>({ save, delayMs: 100, storage: null });
    queue.set('a', 1);
    await vi.advanceTimersByTimeAsync(100);
    await settle(calls[0], { ok: false });
    expect(calls).toHaveLength(1);

    void queue.flush();
    expect(calls).toHaveLength(2);
  });

  it('flush() on an empty queue resolves at once', async () => {
    const { save } = manualSave();
    const queue = createSaveQueue<number>({ save, delayMs: 100, storage: null });
    await expect(queue.flush()).resolves.toBeUndefined();
  });

  it('notifies subscribers and stops after unsubscribe', async () => {
    const { calls, save } = manualSave();
    const queue = createSaveQueue<number>({ save, delayMs: 100, storage: null });
    const listener = vi.fn();
    const unsubscribe = queue.subscribe(listener);

    queue.set('a', 1);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    await vi.advanceTimersByTimeAsync(100);
    await settle(calls[0]);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  describe('persistence', () => {
    it('mirrors unsent edits to storage and clears them once confirmed', async () => {
      const storage = memoryStorage();
      const { calls, save } = manualSave();
      const queue = createSaveQueue<number>({ save, delayMs: 100, storageKey: STORAGE_KEY, storage });

      queue.set('a', 1);
      queue.set('b', 2);
      expect(JSON.parse(storage.data.get(STORAGE_KEY) ?? 'null')).toEqual([
        { key: 'a', value: 1 },
        { key: 'b', value: 2 },
      ]);

      await vi.advanceTimersByTimeAsync(100);
      // Still stored while the request is in flight, so a crash now loses nothing.
      expect(storage.data.has(STORAGE_KEY)).toBe(true);

      await settle(calls[0]);
      expect(storage.data.has(STORAGE_KEY)).toBe(false);
    });

    it('keeps edits in storage after the retries run out', async () => {
      const storage = memoryStorage();
      const { calls, save } = manualSave();
      const queue = createSaveQueue<number>({ save, delayMs: 100, storageKey: STORAGE_KEY, storage, retryDelaysMs: [] });
      queue.set('a', 1);
      await vi.advanceTimersByTimeAsync(100);
      await settle(calls[0], { ok: false });
      expect(JSON.parse(storage.data.get(STORAGE_KEY) ?? 'null')).toEqual([{ key: 'a', value: 1 }]);
    });

    it('restores unsent edits, queues them for sending and returns them', async () => {
      const storage = memoryStorage({
        [STORAGE_KEY]: JSON.stringify([
          { key: 'a', value: 4 },
          { key: 'b', value: 8 },
        ]),
      });
      const { calls, save } = manualSave();
      const queue = createSaveQueue<number>({ save, delayMs: 100, storageKey: STORAGE_KEY, storage });

      expect(queue.restore()).toEqual([
        { key: 'a', value: 4 },
        { key: 'b', value: 8 },
      ]);
      expect(queue.getSnapshot()).toEqual({ status: 'saving', pendingCount: 2 });

      await vi.advanceTimersByTimeAsync(100);
      expect(calls[0]?.batch).toEqual([
        { key: 'a', value: 4 },
        { key: 'b', value: 8 },
      ]);
    });

    it('does not let a restored value replace a newer edit', () => {
      const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify([{ key: 'a', value: 4 }]) });
      const { save } = manualSave();
      const queue = createSaveQueue<number>({ save, delayMs: 100, storageKey: STORAGE_KEY, storage });
      queue.set('a', 99);
      expect(queue.restore()).toEqual([]);
    });

    it('ignores corrupt or mistyped storage', () => {
      const { save } = manualSave();
      const isNumber = (raw: unknown): raw is number => typeof raw === 'number';

      const corrupt = createSaveQueue<number>({
        save,
        delayMs: 100,
        storageKey: STORAGE_KEY,
        storage: memoryStorage({ [STORAGE_KEY]: '{not json' }),
      });
      expect(corrupt.restore()).toEqual([]);

      const mistyped = createSaveQueue<number>({
        save,
        delayMs: 100,
        storageKey: STORAGE_KEY,
        isValue: isNumber,
        storage: memoryStorage({
          [STORAGE_KEY]: JSON.stringify([{ key: 'a', value: 'x' }, { value: 1 }, 'junk', { key: 'b', value: 2 }]),
        }),
      });
      expect(mistyped.restore()).toEqual([{ key: 'b', value: 2 }]);
    });

    it('works without storage', () => {
      const { save } = manualSave();
      const queue = createSaveQueue<number>({ save, delayMs: 100, storageKey: STORAGE_KEY, storage: null });
      queue.set('a', 1);
      expect(queue.restore()).toEqual([]);
    });
  });

  it('accepts injected timers', () => {
    const scheduled: Array<{ callback: () => void; ms: number }> = [];
    const cleared: unknown[] = [];
    const { calls, save } = manualSave();
    const queue = createSaveQueue<number>({
      save,
      delayMs: 250,
      storage: null,
      timers: {
        setTimeout: (callback, ms) => {
          scheduled.push({ callback, ms });
          return scheduled.length;
        },
        clearTimeout: (handle) => void cleared.push(handle),
      },
    });
    queue.set('a', 1);
    queue.set('a', 2);
    expect(scheduled.map((t) => t.ms)).toEqual([250, 250]);
    expect(cleared).toEqual([1]);
    scheduled[1]?.callback();
    expect(calls[0]?.batch).toEqual([{ key: 'a', value: 2 }]);
  });
});
