'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { isActivePath } from './active-path';
import { cn } from './cn';

export type LinkTabItem = { label: string; href: string; exact?: boolean };

/** Horizontal route tabs that scroll on narrow screens and keep the active tab in view. */
export function LinkTabs({ items, className, 'aria-label': ariaLabel = 'Sections' }: { items: ReadonlyArray<LinkTabItem>; className?: string; 'aria-label'?: string }) {
  const pathname = usePathname();
  const activeRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [pathname]);

  return (
    <nav aria-label={ariaLabel} className={cn('-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0', className)}>
      <ul className="flex min-w-max gap-1 border-b border-line">
        {items.map((item) => {
          const active = isActivePath(pathname, item.href, item.exact);
          return (
            <li key={item.href}>
              <Link
                ref={active ? activeRef : undefined}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  '-mb-px inline-flex h-11 items-center border-b-2 px-3 text-sm font-medium whitespace-nowrap',
                  'transition-colors duration-150 focus-visible:outline-offset-[-2px]',
                  active ? 'border-primary text-fg' : 'border-transparent text-fg-muted hover:border-line-strong hover:text-fg',
                )}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
