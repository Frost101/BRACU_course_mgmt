import type { Metadata } from 'next';
import { unstable_rethrow, redirect } from 'next/navigation';
import Link from 'next/link';
import { AuthLayout } from '@/components/auth/auth-layout';
import { FormAlert } from '@/components/auth/form-alert';
import { homeFor } from '@/components/auth/signed-in-redirect';
import { StaffSignInForm } from '@/components/auth/sign-in-form';
import { ensureOwner, type EnsureOwnerResult } from '@/lib/auth/bootstrap';
import { getCurrentUser } from '@/lib/auth/session';
import type { CurrentUser } from '@/lib/auth/types';
import { isDatabaseError } from '@/lib/db';
import { routes } from '@/lib/routes';

export const metadata: Metadata = { title: 'Staff sign in' };

function DatabaseSetupCard() {
  return (
    <AuthLayout title="Database not reachable" description="The app cannot open its database, so nobody can sign in yet." width="md">
      <ol className="flex list-decimal flex-col gap-3 pl-5 text-sm leading-6 text-fg marker:text-fg-faint">
        <li>
          In Vercel, set <code className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[13px]">TURSO_DATABASE_URL</code> and{' '}
          <code className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[13px]">TURSO_AUTH_TOKEN</code> under Settings, Environment Variables, then redeploy.
        </li>
        <li>If the Turso database was archived after 10 quiet days, unarchive it in the Turso dashboard.</li>
        <li>Check that the token has not expired and belongs to this database.</li>
        <li>
          Running locally? Set <code className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[13px]">DATABASE_URL</code> and run{' '}
          <code className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[13px]">npm run db:migrate</code>.
        </li>
      </ol>
      <p className="mt-5 text-sm text-fg-muted">Reload this page once the database is back.</p>
    </AuthLayout>
  );
}

function OwnerNotice({ status }: { status: EnsureOwnerResult['status'] }) {
  if (status === 'created') {
    return (
      <FormAlert tone="success">
        The owner account was created from ADMIN_EMAIL and ADMIN_PASSWORD. Sign in with them, then choose a new password.
      </FormAlert>
    );
  }
  if (status === 'missing-env') {
    return (
      <FormAlert tone="warning">
        There is no owner account yet. Set ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters in your Vercel environment variables, then redeploy.
      </FormAlert>
    );
  }
  if (status === 'weak-password') {
    return (
      <FormAlert tone="warning">
        ADMIN_PASSWORD is shorter than 12 characters. Set a longer one in your Vercel environment variables, then redeploy.
      </FormAlert>
    );
  }
  return null;
}

export default async function StaffLoginPage() {
  let user: CurrentUser | null = null;
  let ownerStatus: EnsureOwnerResult['status'] = 'exists';
  let databaseProblem = false;
  try {
    user = await getCurrentUser();
    if (user === null) ownerStatus = (await ensureOwner()).status;
  } catch (error) {
    unstable_rethrow(error);
    // These two calls only touch the database. isDatabaseError misses some driver messages
    // (for example "ConnectionFailed(...)" for an unreachable file), so any other failure counts as a setup problem too.
    if (!isDatabaseError(error)) console.error('Staff sign in page: unexpected error, showing the setup card', error);
    databaseProblem = true;
  }
  if (user !== null) redirect(homeFor(user));
  if (databaseProblem) return <DatabaseSetupCard />;

  return (
    <AuthLayout
      title="Staff sign in"
      description="For teachers and assistants."
      footer={
        <Link href={routes.home()} className="font-medium text-primary-ink hover:underline">
          Student sign in
        </Link>
      }
    >
      <div className="flex flex-col gap-4">
        <OwnerNotice status={ownerStatus} />
        <StaffSignInForm />
      </div>
    </AuthLayout>
  );
}
