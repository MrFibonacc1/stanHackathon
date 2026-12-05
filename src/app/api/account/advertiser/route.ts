// POST /api/account/advertiser { name, website? }: creates (or returns) the account's brand.
import { createBrand } from '@/lib/accounts';
import { jsonBody, withUser } from '@/lib/accounts/http';
import { fail } from '@/lib/store/http';

export async function POST(request: Request) {
  const body = await jsonBody(request);
  if (body === null) return fail('Send a JSON body.');
  if ((body as { __tooLarge?: boolean }).__tooLarge) return fail('That request is too large.', 413);
  return withUser((user) => createBrand(user, body));
}
