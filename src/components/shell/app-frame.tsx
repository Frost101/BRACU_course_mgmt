'use client';

import type { ReactNode } from 'react';
import { MobileNav, MobileNavSlot } from './mobile-nav';

export type AppFrameProps = {
  /** Navigation column, usually a SideNav. Fixed on lg and up, in a sheet below. */
  sidebar: ReactNode;
  /** Usually a TopBar. */
  topBar: ReactNode;
  children: ReactNode;
};

export function AppFrame({ sidebar, topBar, children }: AppFrameProps) {
  return (
    <div className="min-h-dvh bg-canvas">
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-surface px-3 py-2 text-sm font-medium text-fg shadow-pop focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <aside
        data-print-hide=""
        className="fixed inset-y-0 left-0 z-20 hidden w-64 border-r border-line bg-canvas-subtle lg:block"
      >
        {sidebar}
      </aside>
      <div className="flex min-h-dvh min-w-0 flex-col lg:pl-64">
        <MobileNavSlot.Provider value={<MobileNav>{sidebar}</MobileNav>}>{topBar}</MobileNavSlot.Provider>
        <main id="main" className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
