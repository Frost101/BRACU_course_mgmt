'use client';

import { useId, type ReactNode } from 'react';
import { cn } from './cn';
import { useFieldControl } from './field-context';

export type SwitchProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
  className?: string;
};

export function Switch({ checked, onChange, label, description, disabled, id, className, ...rest }: SwitchProps) {
  const fallbackId = useId();
  const control = useFieldControl({ id });
  const buttonId = control.id ?? fallbackId;

  const track = (
    <button
      type="button"
      role="switch"
      id={buttonId}
      aria-checked={checked}
      aria-label={rest['aria-label']}
      aria-describedby={control['aria-describedby']}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full border border-transparent',
        'transition-colors duration-200 ease-out disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-accent-strong' : 'bg-line-strong',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none block size-[18px] rounded-full bg-white shadow-sm transition-transform duration-200 ease-out',
          checked ? 'translate-x-[18px]' : 'translate-x-[2px]',
        )}
      />
    </button>
  );

  if (!label) return <span className={cn('inline-flex', className)}>{track}</span>;
  return (
    <div className={cn('flex items-start gap-3', className)}>
      {track}
      <label htmlFor={buttonId} className={cn('flex flex-col text-sm', disabled ? 'cursor-not-allowed' : 'cursor-pointer')}>
        <span className="font-medium text-fg">{label}</span>
        {description ? <span className="text-[13px] leading-5 text-fg-muted">{description}</span> : null}
      </label>
    </div>
  );
}
