import { TriangleAlert } from 'lucide-react';

/** Shown to the owner while ADMIN_PASSWORD is still set after the first password change. */
export function AdminBanner() {
  return (
    <div role="status" className="mb-6 flex items-start gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <p className="font-medium">Remove ADMIN_PASSWORD from your Vercel environment variables.</p>
    </div>
  );
}
