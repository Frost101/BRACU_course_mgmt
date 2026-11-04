import Link from 'next/link';
import { AuthLayout } from '@/components/auth/auth-layout';
import { FormAlert } from '@/components/auth/form-alert';
import { ResetForm } from '@/components/auth/reset-form';
import { redirectIfSignedIn } from '@/components/auth/signed-in-redirect';
import { routes } from '@/lib/routes';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Shared body of /reset and /staff/reset. Reads the token on the server and never writes. */
export async function ResetPage({ userType, searchParams }: { userType: 'student' | 'staff'; searchParams: SearchParams }) {
  await redirectIfSignedIn();
  const raw = (await searchParams).token;
  const token = typeof raw === 'string' ? raw.trim() : '';
  const forgotHref = userType === 'staff' ? routes.staffForgot() : routes.forgot();

  if (token === '') {
    return (
      <AuthLayout title="Reset link needed">
        <div className="flex flex-col gap-4">
          <FormAlert tone="warning">This page needs the link from your reset email.</FormAlert>
          <Link href={forgotHref} className="text-sm font-medium text-primary-ink hover:underline">
            Request a new reset link
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Choose a new password" description="You will be signed in once it is saved.">
      <ResetForm token={token} userType={userType} />
    </AuthLayout>
  );
}
