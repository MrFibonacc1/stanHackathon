// POST /api/account/reset: start onboarding over (clears role and answers, unlinks upload and brand; deletes nothing).
import { resetAccount } from '@/lib/accounts';
import { withUser } from '@/lib/accounts/http';

export async function POST() {
  return withUser((user) => resetAccount(user));
}
