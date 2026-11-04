'use client';

import { useEffect, useRef, type MouseEvent, type PointerEvent, type RefObject, type SyntheticEvent } from 'react';
import { lockBodyScroll } from './scroll-lock';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusInitial(dialog: HTMLDialogElement): void {
  const preferred = dialog.querySelector<HTMLElement>('[data-autofocus]');
  const target = preferred ?? dialog.querySelector<HTMLElement>(`[data-dialog-body] ${FOCUSABLE}`);
  target?.focus();
}

export type NativeDialogBindings = {
  ref: RefObject<HTMLDialogElement | null>;
  onCancel: (event: SyntheticEvent<HTMLDialogElement>) => void;
  onPointerDown: (event: PointerEvent<HTMLDialogElement>) => void;
  onClick: (event: MouseEvent<HTMLDialogElement>) => void;
};

/**
 * Keeps a native <dialog> in step with an `open` prop. Escape and a click on the backdrop call onClose,
 * the page scroll is locked while open, and focus goes back to the element that opened it.
 */
export function useNativeDialog(open: boolean, onClose: () => void): NativeDialogBindings {
  const ref = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  const pressStartedOnBackdrop = useRef(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!dialog.open) dialog.showModal();
    const unlock = lockBodyScroll();
    focusInitial(dialog);
    return () => {
      unlock();
      if (dialog.open) dialog.close();
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);

  return {
    ref,
    onCancel: (event) => {
      // The prop stays the source of truth, so keep the dialog open until the parent closes it.
      event.preventDefault();
      onCloseRef.current();
    },
    onPointerDown: (event) => {
      pressStartedOnBackdrop.current = event.target === event.currentTarget;
    },
    onClick: (event) => {
      const startedOnBackdrop = pressStartedOnBackdrop.current;
      pressStartedOnBackdrop.current = false;
      if (startedOnBackdrop && event.target === event.currentTarget) onCloseRef.current();
    },
  };
}
