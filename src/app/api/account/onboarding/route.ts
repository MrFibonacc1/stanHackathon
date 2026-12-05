// PATCH /api/account/onboarding { data?, done? }: merges onboarding answers; done finishes onboarding.
import { saveOnboarding } from '@/lib/accounts';
import { jsonBody, withUser } from '@/lib/accounts/http';
import { fail } from '@/lib/store/http';

export async function PATCH(request: Request) {
  const body = await jsonBody(request);
  if (body === null) return fail('Send a JSON body.');
  if ((body as { __tooLarge?: boolean }).__tooLarge) return fail('That request is too large.', 413);
  return withUser((user) => saveOnboarding(user, body));
}
