'use client';

import { LogOut, User } from 'lucide-react';
import { useRef } from 'react';
import { Menu } from '@/components/ui/menu';
import { routes } from '@/lib/routes';
import { signOut } from '@/server/actions/auth';

/** Student account menu: trigger shows the first name, items are Account and Sign out. */
export function AccountMenu({ name, accountHref = routes.meAccount() }: { name: string; accountHref?: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const firstName = name.trim().split(/\s+/)[0] ?? name;
  return (
    <>
      <Menu
        label={`Account menu for ${name}`}
        align="end"
        trigger={
          <>
            <User aria-hidden="true" />
            <span className="max-w-28 truncate">{firstName}</span>
          </>
        }
        items={[
          { label: 'Account', href: accountHref, icon: <User aria-hidden="true" /> },
          { label: 'Sign out', onSelect: () => formRef.current?.requestSubmit(), icon: <LogOut aria-hidden="true" /> },
        ]}
      />
      <form ref={formRef} action={signOut} hidden />
    </>
  );
}
