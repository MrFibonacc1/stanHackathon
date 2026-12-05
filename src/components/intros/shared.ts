'use client';

import { readIdentity, type IntroStatus } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';

/** The member token for `viewer`, when this browser is that member. Seed personas need none. */
export function tokenFor(viewer: PersonId): string | undefined {
  const id = readIdentity();
  return id && id.uploaderId === viewer ? id.deleteToken : undefined;
}

export const firstName = (name: string | undefined) => (name ?? '').trim().split(/\s+/)[0] || 'them';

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
