'use client';

import { useId, type ReactNode } from 'react';
import { cn } from './cn';
import { ModalBody, ModalFooter, ModalHeader } from './modal-parts';
import { useNativeDialog } from './use-native-dialog';

export type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
};

const widths: Record<NonNullable<DialogProps['size']>, string> = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
};

/** Content is mounted only while open, so forms inside start fresh each time. */
export function Dialog({ open, onClose, title, description, children, footer, size = 'md' }: DialogProps) {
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
        'm-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-hidden rounded-2xl border border-line bg-surface p-0 text-fg shadow-pop',
        'backdrop:bg-backdrop backdrop:animate-fade-in open:animate-pop-in',
        widths[size],
      )}
      {...handlers}
    >
      {open ? (
        <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
          <ModalHeader titleId={titleId} descriptionId={descriptionId} title={title} description={description} onClose={onClose} />
          {children ? <ModalBody>{children}</ModalBody> : null}
          {footer ? <ModalFooter>{footer}</ModalFooter> : null}
        </div>
      ) : null}
    </dialog>
  );
}
