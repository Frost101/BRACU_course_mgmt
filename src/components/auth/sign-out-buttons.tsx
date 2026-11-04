'use client';

import { LogOut } from 'lucide-react';
import { useRef } from 'react';
import { useFormStatus } from 'react-dom';
import { Button } from '@/components/ui/button';
import type { ButtonSize, ButtonVariant } from '@/components/ui/button-styles';
import { useConfirm } from '@/components/ui/confirm';
import { signOut, signOutAllDevices } from '@/server/actions/auth';

type SubmitProps = { variant: ButtonVariant; size: ButtonSize; className?: string; label: string; showIcon: boolean };

function Submit({ variant, size, className, label, showIcon }: SubmitProps) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} size={size} loading={pending} className={className}>
      {showIcon && !pending ? <LogOut aria-hidden="true" /> : null}
      {label}
    </Button>
  );
}

export type SignOutButtonProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  label?: string;
  /** Leading log-out icon. Default true. */
  icon?: boolean;
};

/** A form whose action is signOut. Works without JavaScript. */
export function SignOutButton({ variant = 'ghost', size = 'md', className, label = 'Sign out', icon = true }: SignOutButtonProps) {
  return (
    <form action={signOut} className="contents">
      <Submit variant={variant} size={size} className={className} label={label} showIcon={icon} />
    </form>
  );
}

/** Asks first, then runs signOutAllDevices. */
export function SignOutAllButton({ variant = 'secondary', size = 'md', className, label = 'Sign out of all devices' }: Omit<SignOutButtonProps, 'icon'>) {
  const confirm = useConfirm();
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={formRef}
      action={signOutAllDevices}
      className="contents"
      onSubmit={(event) => {
        // The first submit is held back until the person confirms, then requestSubmit sends it again.
        if (formRef.current?.dataset.confirmed === 'true') return;
        event.preventDefault();
        void confirm({
          title: 'Sign out of all devices?',
          body: 'You will be signed out here and on every other browser or phone where you are signed in.',
          confirmLabel: 'Sign out everywhere',
        }).then((yes) => {
          if (!yes || formRef.current === null) return;
          formRef.current.dataset.confirmed = 'true';
          formRef.current.requestSubmit();
        });
      }}
    >
      <Submit variant={variant} size={size} className={className} label={label} showIcon={false} />
    </form>
  );
}
