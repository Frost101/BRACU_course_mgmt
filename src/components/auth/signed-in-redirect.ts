import 'server-only';
import { redirect, unstable_rethrow } from 'next/navigation';
import { isDatabaseError } from '@/lib/db';
import type { CurrentUser } from '@/lib/auth/types';
import { getCurrentUser } from '@/lib/auth/session';
import { routes } from '@/lib/routes';

/** Where a signed-in person belongs. */
export function homeFor(user: CurrentUser): string {
  const mustChange = user.type === 'staff' ? user.staff.mustChangePassword : user.student.mustChangePassword;
  if (mustChange) return routes.accountPassword();
  return user.type === 'staff' ? routes.dashboard() : routes.me();
}

/**
 * Public pages: send signed-in people to their home. A database problem counts as "not signed in" so the
 * page can still render and explain itself. This is UX only, every protected page guards itself.
 */
export async function redirectIfSignedIn(): Promise<void> {
  let user: CurrentUser | null = null;
  try {
    user = await getCurrentUser();
  } catch (error) {
    // Control-flow errors must pass through. Anything else is a database problem: the page still renders.
    unstable_rethrow(error);
    if (!isDatabaseError(error)) console.error('Could not read the session for a public page', error);
  }
  if (user !== null) redirect(homeFor(user));
}
