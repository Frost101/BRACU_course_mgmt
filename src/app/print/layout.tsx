import type { ReactNode } from 'react';
import { PrintButton } from '@/components/print/print-button';
import './print.css';

// No app shell. The wrapper pins the light theme and print.css sets the A4 page.
export default function PrintLayout({ children }: { children: ReactNode }) {
  return (
    <div data-theme="light" className="print-sheet min-h-dvh bg-canvas text-fg">
      <div data-print-hide="" className="sticky top-0 z-10 border-b border-line bg-canvas-subtle">
        <div className="mx-auto flex h-12 max-w-[210mm] items-center justify-between gap-3 px-4">
          <p className="text-sm text-fg-muted">Print preview, A4</p>
          <PrintButton />
        </div>
      </div>
      <main className="print-page mx-auto w-full max-w-[210mm] px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
