'use client';

import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { SaveStatus } from '@/components/ui/save-status';
import type { SaveEntry, SaveOutcome, SaveStatusValue } from '@/components/ui/save-queue';
import { Switch } from '@/components/ui/switch';
import { useAutosaveQueue } from '@/components/ui/use-autosave-queue';
import { StyleSection } from './section';

const STATES: Array<{ status: SaveStatusValue; pendingCount: number }> = [
  { status: 'idle', pendingCount: 0 },
  { status: 'saving', pendingCount: 3 },
  { status: 'saved', pendingCount: 0 },
  { status: 'error', pendingCount: 2 },
];

const isString = (raw: unknown): raw is string => typeof raw === 'string';

export function AutosaveDemo() {
  const [offline, setOffline] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({ quiz1: '', quiz2: '' });
  const [requests, setRequests] = useState(0);

  async function save(batch: Array<SaveEntry<string>>): Promise<SaveOutcome> {
    await new Promise((resolve) => setTimeout(resolve, 500));
    setRequests((count) => count + 1);
    return { ok: !offline && batch.length > 0 };
  }

  const queue = useAutosaveQueue<string>({ save, delayMs: 600, storageKey: 'styleguide-autosave', isValue: isString });

  function edit(key: string, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
    queue.set(key, value);
  }

  return (
    <StyleSection id="autosave" title="Save status and autosave" description="Type, wait 600 ms, and the batch is sent. Turn the connection off to see the retries (1 s, 2 s, 4 s) and the error state.">
      <Card title="Every state" headingAs="h3">
        <div className="grid gap-4 sm:grid-cols-4">
          {STATES.map((state) => (
            <div key={state.status} className="rounded-lg border border-line px-3 py-3">
              <p className="mb-2 font-mono text-xs text-fg-faint">{state.status}</p>
              <SaveStatus status={state.status} pendingCount={state.pendingCount} onRetry={() => undefined} />
            </div>
          ))}
        </div>
      </Card>
      <Card
        title="Live queue"
        description={`${requests} requests sent. ${queue.restored.length > 0 ? `${queue.restored.length} unsent edits restored from last time.` : ''}`}
        actions={<SaveStatus status={queue.status} pendingCount={queue.pendingCount} onRetry={() => void queue.retry()} />}
        headingAs="h3"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Quiz 1 mark">
            <Input inputMode="decimal" value={values.quiz1 ?? ''} onChange={(event) => edit('quiz1', event.target.value)} />
          </Field>
          <Field label="Quiz 2 mark">
            <Input inputMode="decimal" value={values.quiz2 ?? ''} onChange={(event) => edit('quiz2', event.target.value)} />
          </Field>
        </div>
        <div className="mt-4">
          <Switch checked={offline} onChange={setOffline} label="Simulate a lost connection" />
        </div>
      </Card>
    </StyleSection>
  );
}
