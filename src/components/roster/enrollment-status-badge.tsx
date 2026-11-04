import { Badge } from '@/components/ui/badge';

export function EnrollmentStatusBadge({ status }: { status: 'active' | 'withdrawn' }) {
  return status === 'active' ? (
    <Badge tone="accent" dot>
      Active
    </Badge>
  ) : (
    <Badge tone="neutral" dot>
      Withdrawn
    </Badge>
  );
}
