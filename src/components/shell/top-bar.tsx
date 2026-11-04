'use client';

import { useContext, type ReactNode } from 'react';
import { MobileNavSlot } from './mobile-nav';

export type TopBarProps = {
  left?: ReactNode;
  right?: ReactNode;
};

/** Sticky bar. Inside AppFrame it also shows the menu button below the lg breakpoint. */
export function TopBar({ left, right }: TopBarProps) {
  const mobileNav = useContext(MobileNavSlot);
  return (
    <header
      data-print-hide=""
      className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur supports-[backdrop-filter]:bg-canvas/75"
    >
      <div className="mx-auto flex h-14 w-full max-w-[1400px] items-center gap-3 px-4 sm:px-6 lg:px-8">
        {mobileNav ? <div className="-ml-2 lg:hidden">{mobileNav}</div> : null}
        <div className="flex min-w-0 flex-1 items-center gap-3">{left}</div>
        {right ? <div className="flex shrink-0 items-center gap-1.5">{right}</div> : null}
      </div>
    </header>
  );
}
