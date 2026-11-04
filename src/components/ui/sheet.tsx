'use client';

import { useId } from 'react';
import { cn } from './cn';
import type { DialogProps } from './dialog';
import { ModalBody, ModalFooter, ModalHeader } from './modal-parts';
import { useNativeDialog } from './use-native-dialog';

export type SheetProps = Omit<DialogProps, 'size'> & {
  side?: 'left' | 'right';
  /** Removes the body padding, for content that brings its own (a navigation list). */
  flush?: boolean;
  /** Shows only the close button. The title stays available to screen readers. */
  hideTitle?: boolean;
};

/** Side panel on a native <dialog>. Same API as Dialog. */
export function Sheet({ open, onClose, title, description, children, footer, side = 'right', flush = false, hideTitle = false }: SheetProps) {
  const id = useId();
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;
  const { ref, ...handlers } = useNativeDialog(open, onClose);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      className={cn(
        'm-0 h-dvh max-h-none w-[min(24rem,100vw)] max-w-none overflow-hidden rounded-none border-line bg-surface p-0 text-fg shadow-pop',
        'backdrop:bg-backdrop backdrop:animate-fade-in',
        side === 'right' ? 'ml-auto border-l open:animate-slide-in-right' : 'mr-auto border-r open:animate-slide-in-left',
      )}
      {...handlers}
    >
      {open ? (
        <div className="flex h-dvh flex-col">
          <ModalHeader titleId={titleId} descriptionId={descriptionId} title={title} description={description} hideTitle={hideTitle} onClose={onClose} />
          {children ? <ModalBody flush={flush}>{children}</ModalBody> : null}
          {footer ? <ModalFooter>{footer}</ModalFooter> : null}
        </div>
      ) : null}
    </dialog>
  );
}
