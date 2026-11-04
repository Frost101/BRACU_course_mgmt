import type { Metadata } from 'next';
import { ResetPage } from '@/components/auth/reset-page';

export const metadata: Metadata = { title: 'Reset password' };

export default function StudentResetPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <ResetPage userType="student" searchParams={searchParams} />;
}
