import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from './cn';

function CloseButton({ onClose, className }: { onClose: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-label="Close"
      onClick={onClose}
      className={cn(
        'inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-fg-muted transition-colors duration-150 hover:bg-surface-2 hover:text-fg',
        className,
      )}
    >
      <X aria-hidden="true" className="size-[18px]" />
    </button>
  );
}

export function ModalHeader({
  titleId,
  descriptionId,
  title,
  description,
  hideTitle = false,
  onClose,
}: {
  titleId: string;
  descriptionId: string;
  title: ReactNode;
  description?: ReactNode;
  /** Keeps the title for screen readers and shows only the close button. */
  hideTitle?: boolean;
  onClose: () => void;
}) {
  if (hideTitle) {
    return (
      <header className="absolute top-2.5 right-3 z-10">
        <h2 id={titleId} className="sr-only">
          {title}
        </h2>
        <CloseButton onClose={onClose} />
      </header>
    );
  }
  return (
    <header className="flex items-start justify-between gap-4 px-5 pt-5 pb-3">
      <div className="min-w-0">
        <h2 id={titleId} className="text-lg leading-6 font-semibold text-fg">
          {title}
        </h2>
        {description ? (
          <p id={descriptionId} className="mt-1 text-sm leading-6 text-fg-muted">
            {description}
          </p>
        ) : null}
      </div>
      <CloseButton onClose={onClose} className="-mt-1 -mr-2" />
    </header>
  );
}

export function ModalBody({ children, flush = false }: { children: ReactNode; flush?: boolean }) {
  return (
    <div data-dialog-body="" className={cn('min-h-0 flex-1 overflow-y-auto text-sm leading-6', !flush && 'px-5 py-3')}>
      {children}
    </div>
  );
}

export function ModalFooter({ children }: { children: ReactNode }) {
  return (
    <footer className="flex flex-col-reverse gap-2 border-t border-line bg-canvas-subtle px-5 py-3.5 sm:flex-row sm:justify-end">
      {children}
    </footer>
  );
}
