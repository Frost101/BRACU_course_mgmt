'use client';

import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Opens the browser print dialog. Hidden when printing. */
export function PrintButton({ label = 'Print' }: { label?: string }) {
  return (
    <Button size="sm" data-print-hide="" onClick={() => window.print()}>
      <Printer aria-hidden="true" />
      {label}
    </Button>
  );
}
