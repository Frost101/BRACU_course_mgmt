'use client';

import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from './cn';

type ToastTone = 'success' | 'error' | 'info';
type ToastItem = { id: number; tone: ToastTone; message: string };

export type ToastApi = {
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

const MAX_VISIBLE = 4;
const DISMISS_MS: Record<ToastTone, number> = { success: 4000, info: 4000, error: 7000 };

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast needs ToastProvider above it (it is mounted in app/layout.tsx).');
  return api;
}

const toneStyles: Record<ToastTone, { icon: ReactNode; className: string }> = {
  success: { icon: <CircleCheck className="size-[18px] text-accent" />, className: 'border-line' },
  error: { icon: <CircleAlert className="size-[18px] text-danger" />, className: 'border-danger/40' },
  info: { icon: <Info className="size-[18px] text-primary" />, className: 'border-line' },
};

function ToastCard({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: number) => void }) {
  const timer = useRef<number | undefined>(undefined);

  const start = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => onDismiss(toast.id), DISMISS_MS[toast.tone]);
  }, [onDismiss, toast.id, toast.tone]);
  const pause = useCallback(() => window.clearTimeout(timer.current), []);

  useEffect(() => {
    start();
    return pause;
  }, [start, pause]);

  const style = toneStyles[toast.tone];
  return (
    <div
      onPointerEnter={pause}
      onPointerLeave={start}
      onFocus={pause}
      onBlur={start}
      className={cn(
        'pointer-events-auto flex animate-toast-in items-start gap-3 rounded-xl border bg-surface py-3 pr-2 pl-4 text-sm leading-5 text-fg shadow-pop',
        style.className,
      )}
    >
      <span aria-hidden="true" className="mt-px flex shrink-0">
        {style.icon}
      </span>
      <p className="min-w-0 flex-1 py-px break-words">{toast.message}</p>
      <button
        type="button"
        aria-label="Dismiss message"
        onClick={() => onDismiss(toast.id)}
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-fg-muted transition-colors duration-150 hover:bg-surface-2 hover:text-fg"
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const regionRef = useRef<HTMLDivElement>(null);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const push = useCallback((tone: ToastTone, message: string) => {
    const id = nextId.current;
    nextId.current += 1;
    setToasts((current) => [...current.slice(-(MAX_VISIBLE - 1)), { id, tone, message }]);
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      success: (message) => push('success', message),
      error: (message) => push('error', message),
      info: (message) => push('info', message),
    }),
    [push],
  );

  // The region is a popover so it sits in the top layer, above any open dialog. Showing it again
  // after each new toast lifts it above a dialog that opened later.
  const newest = toasts.at(-1)?.id;
  useEffect(() => {
    const region = regionRef.current;
    if (!region || typeof region.showPopover !== 'function') return;
    if (region.matches(':popover-open')) region.hidePopover();
    if (newest !== undefined) region.showPopover();
  }, [newest]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        ref={regionRef}
        popover="manual"
        role="region"
        aria-label="Notifications"
        aria-live="polite"
        data-print-hide=""
        className="pointer-events-none fixed inset-auto right-3 bottom-3 left-3 m-0 flex flex-col gap-2 overflow-visible border-0 bg-transparent p-0 sm:right-5 sm:bottom-5 sm:left-auto sm:w-96"
      >
        {toasts.map((toast) => (
          <ToastCard key={toast.id} toast={toast} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}
