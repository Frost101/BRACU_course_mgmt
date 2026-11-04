'use client';

import { useId, useMemo, type ReactNode } from 'react';
import { cn } from './cn';
import { FieldContext, type FieldControl } from './field-context';
import { Label } from './label';

export type FieldProps = {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  className?: string;
};

/** Wires the label, hint and error to the control inside it (Input, Select, Textarea, Switch). */
export function Field({ label, hint, error, children, className }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const hasError = Boolean(error);
  const describedBy = [hint ? hintId : null, hasError ? errorId : null].filter(Boolean).join(' ') || undefined;
  const control = useMemo<FieldControl>(
    () => ({ id, describedBy, invalid: hasError }),
    [id, describedBy, hasError],
  );

  return (
    <FieldContext.Provider value={control}>
      <div className={cn('flex flex-col gap-1.5', className)}>
        <Label htmlFor={id}>{label}</Label>
        {children}
        {hint ? (
          <p id={hintId} className="text-[13px] leading-5 text-fg-muted">
            {hint}
          </p>
        ) : null}
        {hasError ? (
          <p id={errorId} role="alert" className="text-[13px] leading-5 font-medium text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
}
