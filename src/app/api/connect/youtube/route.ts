// DELETE /api/connect/youtube: forget the connected channel (signed-in account).
import { getAccount } from '@/lib/accounts';
import { withUser } from '@/lib/accounts/http';
import { removeConnection } from '@/lib/tracking/connections';

export async function DELETE() {
  return withUser(async (user) => { await removeConnection(user.id, 'youtube'); return getAccount(user); });
}
