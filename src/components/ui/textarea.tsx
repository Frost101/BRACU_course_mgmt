'use client';

import type { Ref, TextareaHTMLAttributes } from 'react';
import { cn } from './cn';
import { useFieldControl } from './field-context';
import { controlClasses } from './input';

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> };

export function Textarea({
  className,
  id,
  rows = 4,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  ...rest
}: TextareaProps) {
  const control = useFieldControl({ id, 'aria-describedby': describedBy, 'aria-invalid': invalid });
  return <textarea rows={rows} className={cn(controlClasses, 'min-h-20 resize-y px-3 py-2.5 leading-6', className)} {...control} {...rest} />;
}
