import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/components/ui/cn';

export type FormAlertTone = 'danger' | 'warning' | 'success' | 'info';

const TONES: Record<FormAlertTone, string> = {
  danger: 'border-danger/30 bg-danger-soft text-danger',
  warning: 'border-warning/30 bg-warning-soft text-warning',
  success: 'border-accent/30 bg-accent-soft text-accent-ink',
  info: 'border-primary/25 bg-primary-soft text-primary-ink',
};

const ICONS: Record<FormAlertTone, typeof Info> = {
  danger: CircleAlert,
  warning: TriangleAlert,
  success: CircleCheck,
  info: Info,
};

/** Inline notice above or below a form. Danger announces itself, the others are read in order. */
export function FormAlert({ tone = 'danger', children, className }: { tone?: FormAlertTone; children: ReactNode; className?: string }) {
  const Icon = ICONS[tone];
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-sm leading-5', TONES[tone], className)}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1 font-medium">{children}</div>
    </div>
  );
}
