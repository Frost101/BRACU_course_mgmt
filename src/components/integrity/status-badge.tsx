import { Badge, type BadgeTone } from '@/components/ui/badge';
import type { CaseStatus } from '@/lib/validation/integrity';

const TONES: Record<CaseStatus, { tone: BadgeTone; label: string }> = {
  open: { tone: 'warning', label: 'Open' },
  penalized: { tone: 'danger', label: 'Penalized' },
  cleared: { tone: 'accent', label: 'Cleared' },
};

export function StatusBadge({ status }: { status: CaseStatus }) {
  const { tone, label } = TONES[status];
  return (
    <Badge tone={tone} dot>
      {label}
    </Badge>
  );
}
