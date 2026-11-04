'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

export type PasswordFieldProps = {
  label: ReactNode;
  name: string;
  autoComplete: 'current-password' | 'new-password';
  hint?: ReactNode;
  error?: string | null;
  /** Controlled mode, for forms that submit through useAction. Leave both out for a native form. */
  value?: string;
  onChange?: (value: string) => void;
  required?: boolean;
  autoFocus?: boolean;
  maxLength?: number;
} & Pick<InputHTMLAttributes<HTMLInputElement>, 'placeholder'>;

/** Labelled password input with a show/hide button. */
export function PasswordField({ label, name, autoComplete, hint, error, value, onChange, required = true, autoFocus, maxLength = 1024, placeholder }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const controlled = value !== undefined && onChange !== undefined;
  return (
    <Field label={label} hint={hint} error={error}>
      <div className="relative">
        <Input
          name={name}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required={required}
          autoFocus={autoFocus}
          maxLength={maxLength}
          placeholder={placeholder}
          className="pr-11"
          {...(controlled ? { value, onChange: (event) => onChange(event.target.value) } : {})}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-fg-faint transition-colors duration-150 hover:text-fg [&_svg]:size-4"
        >
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </button>
      </div>
    </Field>
  );
}
