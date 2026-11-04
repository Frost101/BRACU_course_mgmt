'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { isActivePath } from '@/components/ui/active-path';
import { cn } from '@/components/ui/cn';

export type SideNavItem = {
  label: string;
  href: string;
  icon?: ReactNode;
  exact?: boolean;
  badge?: string;
};

export type SideNavSection = { title?: string; items: SideNavItem[] };

export type SideNavProps = {
  sections: SideNavSection[];
  footer?: ReactNode;
  /** Shown above the links, usually the BrandMark. */
  header?: ReactNode;
  className?: string;
};

export function SideNav({ sections, footer, header, className }: SideNavProps) {
  const pathname = usePathname();

  return (
    <div className={cn('flex h-full min-h-0 flex-col', className)}>
      {header ? <div className="flex h-14 shrink-0 items-center px-4">{header}</div> : null}
      <nav aria-label="Main" className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {sections.map((section, index) => (
          <div key={section.title ?? index} className={cn(index > 0 && 'mt-5')}>
            {section.title ? (
              <h2 className="mb-1.5 px-2.5 text-xs font-semibold tracking-wide text-fg-faint uppercase">{section.title}</h2>
            ) : null}
            <ul className="flex flex-col gap-0.5">
              {section.items.map((item) => {
                const active = isActivePath(pathname, item.href, item.exact);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium transition-colors duration-150 [&_svg]:size-[18px] [&_svg]:shrink-0',
                        active ? 'bg-primary-soft text-primary-ink' : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
                      )}
                    >
                      {item.icon ? <span aria-hidden="true" className="flex">{item.icon}</span> : null}
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {item.badge ? (
                        <span className="tnum rounded-full bg-surface-2 px-1.5 text-xs leading-5 text-fg-muted">{item.badge}</span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      {footer ? <div className="shrink-0 border-t border-line p-3">{footer}</div> : null}
    </div>
  );
}
