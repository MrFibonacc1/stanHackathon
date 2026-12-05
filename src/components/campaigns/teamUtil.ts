import { readIdentity } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';

export const usd = (n: number) =>
  `$${n.toLocaleString(undefined, { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

/** The member token saved after an upload, when the viewer is that member (seed personas need none in the demo). */
export function memberToken(viewerId: PersonId): string | undefined {
  const me = readIdentity();
  return me && me.uploaderId === viewerId ? me.deleteToken : undefined;
}
