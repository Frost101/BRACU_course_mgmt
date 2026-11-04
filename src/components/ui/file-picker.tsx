'use client';

import { Upload } from 'lucide-react';
import { useId, useRef, useState, type DragEvent } from 'react';
import { cn } from './cn';

export type FilePickerProps = {
  /** Value for the input's accept attribute, for example ".csv,.tsv,text/csv". */
  accept: string;
  onFile: (file: File) => void;
  label?: string;
  hint?: string;
  disabled?: boolean;
  className?: string;
};

export function FilePicker({ accept, onFile, label = 'Choose a file', hint, disabled, className }: FilePickerProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    const file = event.dataTransfer.files[0];
    if (file) onFile(file);
  }

  return (
    <label
      htmlFor={inputId}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        'flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-dashed px-4 py-8 text-center',
        'transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
        dragging ? 'border-primary bg-primary-soft' : 'border-line-strong bg-canvas-subtle hover:bg-surface-2',
        disabled && 'pointer-events-none opacity-50',
        className,
      )}
    >
      <Upload aria-hidden="true" className="size-5 text-primary-ink" />
      <span className="text-sm font-medium text-fg">{label}</span>
      <span className="text-[13px] text-fg-muted">{hint ?? 'or drop it here'}</span>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={accept}
        disabled={disabled}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Clearing the value lets the same file be picked again after a fix.
          event.target.value = '';
          if (file) onFile(file);
        }}
      />
    </label>
  );
}
