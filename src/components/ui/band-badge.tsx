import { Badge, type BadgeTone } from './badge';

export type BandTone = 'good' | 'ok' | 'warn' | 'bad';

const toneMap: Record<BandTone, BadgeTone> = {
  good: 'accent',
  ok: 'primary',
  warn: 'warning',
  bad: 'danger',
};

/** Attendance remark such as Very Good or Barred. */
export function BandBadge({ tone, label }: { tone: BandTone; label: string }) {
  return (
    <Badge tone={toneMap[tone]} dot>
      {label}
    </Badge>
  );
}
