'use client';

import type { InputHTMLAttributes, Ref } from 'react';
import { cn } from './cn';
import { useFieldControl } from './field-context';

export const controlClasses =
  'w-full rounded-lg border border-line-strong bg-surface text-base text-fg shadow-xs sm:text-sm ' +
  'placeholder:text-fg-faint transition-[border-color,box-shadow] duration-150 ease-out ' +
  'hover:border-fg-faint focus-visible:border-ring ' +
  'disabled:cursor-not-allowed disabled:bg-surface-2 disabled:opacity-60 ' +
  'aria-invalid:border-danger aria-invalid:focus-visible:outline-danger';

export type InputProps = InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> };

export function Input({ className, id, 'aria-describedby': describedBy, 'aria-invalid': invalid, ...rest }: InputProps) {
  const control = useFieldControl({ id, 'aria-describedby': describedBy, 'aria-invalid': invalid });
  return <input className={cn(controlClasses, 'h-10 px-3', className)} {...control} {...rest} />;
}
