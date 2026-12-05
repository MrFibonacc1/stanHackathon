'use client';

import { readIdentity, type IntroStatus } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';

/** The member token for `viewer`, when this browser is that member. Seed personas need none. */
export function tokenFor(viewer: PersonId): string | undefined {
  const id = readIdentity();
  return id && id.uploaderId === viewer ? id.deleteToken : undefined;
}

/** A bare social handle used as a name ("itslucianguyen"): no spaces, lowercase, digits, dots or underscores. */
export const isHandle = (name: string | undefined) => /^[a-z0-9._]+$/.test((name ?? '').trim()) && /[a-z]/.test(name ?? '');

/** The name to show: "@itslucianguyen" for a bare handle, the name as given otherwise. */
export const displayName = (name: string | undefined) => {
  const n = (name ?? '').trim();
  return isHandle(n) ? `@${n.replace(/^@/, '')}` : n;
};

export const firstName = (name: string | undefined) => (isHandle(name) ? displayName(name) : (name ?? '').trim().split(/\s+/)[0] || 'them');

export function usd(n: number): string {
  return Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`;
}

export function errMessage(e: unknown, fallback = 'Something went wrong. Try again.'): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

export const introsHref = (viewer: PersonId | null) => (viewer ? `/intros?viewer=${encodeURIComponent(viewer)}` : '/intros');

export const STATUS_LABEL: Record<IntroStatus, string> = {
  awaiting_introducer: 'Waiting on the mutual',
  awaiting_target: 'Waiting on them',
  accepted: 'Accepted',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
};

export const NOTE_MAX = 280;
