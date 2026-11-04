import type { Metadata } from 'next';
import { AuthLayout } from '@/components/auth/auth-layout';
import { ForgotForm } from '@/components/auth/forgot-form';
import { redirectIfSignedIn } from '@/components/auth/signed-in-redirect';

export const metadata: Metadata = { title: 'Staff forgot password' };

export default async function StaffForgotPage() {
  await redirectIfSignedIn();
  return (
    <AuthLayout title="Forgot password" description="Enter your staff email and we will send you a link to choose a new password.">
      <ForgotForm userType="staff" />
    </AuthLayout>
  );
}
