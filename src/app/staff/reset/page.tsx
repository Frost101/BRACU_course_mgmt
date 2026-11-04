import type { Metadata } from 'next';
import { ResetPage } from '@/components/auth/reset-page';

export const metadata: Metadata = { title: 'Staff reset password' };

export default function StaffResetPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <ResetPage userType="staff" searchParams={searchParams} />;
}
