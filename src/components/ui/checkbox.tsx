'use client';

import type { InputHTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from './cn';
import { useFieldControl } from './field-context';

export type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  label?: ReactNode;
  description?: ReactNode;
  ref?: Ref<HTMLInputElement>;
};

/** With no label, pass aria-label so the box still has a name (for example in a table row). */
export function Checkbox({
  label,
  description,
  className,
  id,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  ...rest
}: CheckboxProps) {
  const control = useFieldControl({ id, 'aria-describedby': describedBy, 'aria-invalid': invalid });
  const box = <input type="checkbox" className="cp-checkbox cursor-pointer disabled:cursor-not-allowed" {...control} {...rest} />;
  if (!label) return <span className={cn('inline-flex', className)}>{box}</span>;
  return (
    <label className={cn('flex cursor-pointer items-start gap-2.5 text-sm', className)}>
      <span className="mt-0.5 inline-flex">{box}</span>
      <span className="flex flex-col">
        <span className="font-medium text-fg">{label}</span>
        {description ? <span className="text-[13px] leading-5 text-fg-muted">{description}</span> : null}
      </span>
    </label>
  );
}
