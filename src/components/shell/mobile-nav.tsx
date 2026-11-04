'use client';

import { Menu } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { createContext, useEffect, useState, type ReactNode } from 'react';
import { IconButton } from '@/components/ui/icon-button';
import { Sheet } from '@/components/ui/sheet';

/** AppFrame puts a ready MobileNav here, and TopBar shows it before its own content on small screens. */
export const MobileNavSlot = createContext<ReactNode>(null);

/** Menu button plus a left sheet that holds the same navigation as the desktop sidebar. */
export function MobileNav({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <>
      <IconButton label="Open menu" icon={<Menu aria-hidden="true" />} onClick={() => setOpen(true)} className="lg:hidden" />
      <Sheet open={open} onClose={() => setOpen(false)} title="Menu" side="left" flush hideTitle>
        {/* Links close the sheet. The pathname effect covers navigation that starts elsewhere. */}
        <div
          className="h-full"
          onClick={(event) => {
            if (event.target instanceof Element && event.target.closest('a')) setOpen(false);
          }}
        >
          {children}
        </div>
      </Sheet>
    </>
  );
}
