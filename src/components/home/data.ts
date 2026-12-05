'use client';

import { api, readIdentity, type CreatorDashboard } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';

/** The member token for `viewer`, when this browser is that member. Seed personas need none. */
export function tokenFor(viewer: PersonId): string | undefined {
  const id = readIdentity();
  return id && id.uploaderId === viewer ? id.deleteToken : undefined;
}

// One fetch shared by the home page and the bell, kept for a short while.
const TTL = 30_000;
const cache = new Map<string, { at: number; p: Promise<CreatorDashboard> }>();

export function loadDashboard(viewer: PersonId, fresh = false): Promise<CreatorDashboard> {
  const hit = cache.get(viewer);
  if (!fresh && hit && Date.now() - hit.at < TTL) return hit.p;
  const p = api.dashboard(viewer, tokenFor(viewer));
  cache.set(viewer, { at: Date.now(), p });
  p.catch(() => cache.delete(viewer));
  return p;
}

export const firstName = (name: string | undefined) => (name ?? '').trim().split(/\s+/)[0] || '';

const compactFmt = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
export const compact = (n: number) => compactFmt.format(n);

export function usd(n: number): string {
  return Number.isInteger(n) ? `$${n.toLocaleString('en')}` : `$${n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString('en', { month: 'short', day: 'numeric' });
}

/**
 * "Feb 15". A date-only value ("2027-02-15", or UTC midnight as the API sends deadlines) is a calendar day,
 * so it is read in UTC; otherwise a viewer west of UTC would see the day before.
 */
export const shortDate = (iso: string) => {
  const dayOnly = /^\d{4}-\d{2}-\d{2}(T00:00(:00(\.0+)?)?Z)?$/.test(iso);
  return new Date(iso).toLocaleDateString('en', { month: 'short', day: 'numeric', ...(dayOnly ? { timeZone: 'UTC' } : {}) });
};

/** Adds ?viewer= to an in-app link so "view as" survives navigation. */
export function withViewer(href: string, viewer: PersonId | null): string {
  if (!viewer || !href.startsWith('/')) return href;
  if (/[?&]viewer=/.test(href)) return href;
  const [path, hash] = href.split('#');
  return `${path}${path.includes('?') ? '&' : '?'}viewer=${encodeURIComponent(viewer)}${hash ? `#${hash}` : ''}`;
}
