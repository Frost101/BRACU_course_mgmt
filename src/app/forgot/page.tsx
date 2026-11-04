import type { Metadata } from 'next';
import { AuthLayout } from '@/components/auth/auth-layout';
import { ForgotForm } from '@/components/auth/forgot-form';
import { redirectIfSignedIn } from '@/components/auth/signed-in-redirect';

export const metadata: Metadata = { title: 'Forgot password' };

export default async function ForgotPage() {
  await redirectIfSignedIn();
  return (
    <AuthLayout title="Forgot password" description="Enter your email and we will send you a link to choose a new password.">
      <ForgotForm userType="student" />
    </AuthLayout>
  );
}
