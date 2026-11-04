import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { StudentShell } from '@/components/shell/student-shell';
import { getCurrentUser } from '@/lib/auth/session';
import { routes } from '@/lib/routes';

// UX only. Every page under /me calls requireStudent() itself.
export default async function StudentLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (user === null) redirect(routes.home());
  if (user.type !== 'student') redirect(routes.dashboard());
  if (user.student.mustChangePassword) redirect(routes.accountPassword());
  return <StudentShell student={{ name: user.student.name }}>{children}</StudentShell>;
}
