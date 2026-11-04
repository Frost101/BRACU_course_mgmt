import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthLayout } from '@/components/auth/auth-layout';
import { redirectIfSignedIn } from '@/components/auth/signed-in-redirect';
import { StudentSignInForm } from '@/components/auth/sign-in-form';
import { routes } from '@/lib/routes';

export const metadata: Metadata = { title: 'Sign in' };

export default async function StudentSignInPage() {
  await redirectIfSignedIn();
  return (
    <AuthLayout
      title="Sign in"
      description="Use your email or student ID."
      footer={
        <Link href={routes.staffLogin()} className="font-medium text-primary-ink hover:underline">
          Staff sign in
        </Link>
      }
    >
      <StudentSignInForm />
    </AuthLayout>
  );
}
