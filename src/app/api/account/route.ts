// GET /api/account: the signed-in user's account (created on first call).
import { connection } from 'next/server';
import { getAccount } from '@/lib/accounts';
import { withUser } from '@/lib/accounts/http';

export async function GET() {
  await connection();
  return withUser((user) => getAccount(user));
}
