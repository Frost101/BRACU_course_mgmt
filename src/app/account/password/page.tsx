import type { Metadata } from 'next';
import Link from 'next/link';
import { ChangePasswordForm } from '@/components/auth/change-password-form';
import { SignOutButton } from '@/components/auth/sign-out-buttons';
import { BrandMark } from '@/components/shell/brand-mark';
import { ThemeToggle } from '@/components/shell/theme-toggle';
import { requireSignedIn } from '@/lib/auth/guards';
import { getEnv } from '@/lib/env';
import { routes } from '@/lib/routes';

export const metadata: Metadata = { title: 'Change password' };

export default async function AccountPasswordPage() {
  const user = await requireSignedIn();
  const isStaff = user.type === 'staff';
  const mustChange = isStaff ? user.staff.mustChangePassword : user.student.mustChangePassword;
  const username = isStaff ? user.staff.email : (user.student.email ?? user.student.studentCode);
  const backHref = isStaff ? routes.dashboard() : routes.me();

  return (
    <div className="flex min-h-dvh flex-col bg-canvas-subtle px-4 py-6 sm:px-8">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <BrandMark subtitle={getEnv().institutionName} />
        <ThemeToggle />
      </div>
      <div className="flex flex-1 items-center justify-center py-8 sm:py-12">
        <div className="w-full max-w-md">
          <div className="rounded-2xl border border-line bg-surface p-6 shadow-md sm:p-8">
            <h1 className="text-2xl leading-8 font-semibold tracking-tight text-fg">Change password</h1>
            <p className="mt-1.5 text-sm leading-6 text-fg-muted">
              {mustChange ? 'Choose a new password to continue.' : 'Your other devices will be signed out.'}
            </p>
            <div className="mt-6">
              <ChangePasswordForm username={username} minLength={isStaff ? 12 : 8} />
            </div>
          </div>
          <div className="mt-5 flex items-center justify-between gap-3 text-sm">
            {mustChange ? (
              <span />
            ) : (
              <Link href={backHref} className="font-medium text-primary-ink hover:underline">
                Back
              </Link>
            )}
            <SignOutButton size="sm" />
          </div>
        </div>
      </div>
    </div>
  );
}
