'use client';

import { createContext, useCallback, useContext, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Button } from './button';
import { Dialog } from './dialog';
import { Field } from './field';
import { Input } from './input';

export type ConfirmOptions = {
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  tone?: 'danger' | 'default';
  /** The user must type this exact text before the confirm button enables. */
  typeToConfirm?: string;
};

export type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

export function useConfirm(): ConfirmFn {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error('useConfirm needs ConfirmProvider above it (it is mounted in app/layout.tsx).');
  return confirm;
}

type Pending = { id: number; options: ConfirmOptions; resolve: (answer: boolean) => void };

function ConfirmDialog({ pending, onAnswer }: { pending: Pending; onAnswer: (answer: boolean) => void }) {
  const formId = useId();
  const [typed, setTyped] = useState('');
  const { options } = pending;
  const required = options.typeToConfirm;
  const unlocked = required === undefined || typed === required;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (unlocked) onAnswer(true);
  }

  return (
    <Dialog
      open
      onClose={() => onAnswer(false)}
      title={options.title}
      size="sm"
      footer={
        <>
          <Button
            variant="secondary"
            onClick={() => onAnswer(false)}
            data-autofocus={required === undefined ? '' : undefined}
          >
            Cancel
          </Button>
          <Button type="submit" form={formId} variant={options.tone === 'danger' ? 'danger' : 'primary'} disabled={!unlocked}>
            {options.confirmLabel}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        {options.body ? <div className="text-fg-muted">{options.body}</div> : null}
        {required !== undefined ? (
          <Field label={`Type ${required} to confirm`}>
            <Input
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              data-autofocus=""
            />
          </Field>
        ) : null}
      </form>
    </Dialog>
  );
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  const nextId = useRef(1);

  const answer = useCallback((value: boolean) => {
    const current = pendingRef.current;
    if (!current) return;
    pendingRef.current = null;
    setPending(null);
    current.resolve(value);
  }, []);

  const confirm = useCallback<ConfirmFn>((options) => {
    // A second request while one is open cancels the first.
    pendingRef.current?.resolve(false);
    return new Promise<boolean>((resolve) => {
      const next: Pending = { id: nextId.current, options, resolve };
      nextId.current += 1;
      pendingRef.current = next;
      setPending(next);
    });
  }, []);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending ? <ConfirmDialog key={pending.id} pending={pending} onAnswer={answer} /> : null}
    </ConfirmContext.Provider>
  );
}
