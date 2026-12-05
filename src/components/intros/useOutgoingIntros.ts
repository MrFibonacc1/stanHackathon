'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { api, type IntroRequest } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { tokenFor } from './shared';

/**
 * The viewer's sent intro requests, fetched once per viewer and shared by every card on the page,
 * so "Ask for an intro" can turn into "Introduced" or "Request pending".
 */
const cache = new Map<PersonId, IntroRequest[]>();
const inflight = new Map<PersonId, Promise<void>>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function loadOutgoing(viewer: PersonId, force = false): Promise<void> {
  if (!force && cache.has(viewer)) return Promise.resolve();
  const running = inflight.get(viewer);
  if (running && !force) return running;
  const p = api.intros(viewer, tokenFor(viewer))
    .then((inbox) => { cache.set(viewer, inbox.outgoing); emit(); })
    .catch(() => {})
    .finally(() => { if (inflight.get(viewer) === p) inflight.delete(viewer); });
  inflight.set(viewer, p);
  return p;
}

/** Remember a request the viewer just sent (or got back), without a refetch. */
export function rememberIntro(viewer: PersonId, intro: IntroRequest) {
  const list = cache.get(viewer) ?? [];
  cache.set(viewer, [intro, ...list.filter((r) => r.id !== intro.id)]);
  emit();
}

export type IntroWith = 'accepted' | 'pending' | null;

/** Where the viewer stands with `target`: already introduced, a request still open, or nothing yet. */
export function introWith(list: IntroRequest[] | undefined, target: PersonId): IntroWith {
  if (!list) return null;
  const mine = list.filter((r) => r.target.id === target);
  if (mine.some((r) => r.status === 'accepted')) return 'accepted';
  if (mine.some((r) => r.status === 'awaiting_introducer' || r.status === 'awaiting_target')) return 'pending';
  return null;
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function useIntroWith(viewer: PersonId | null | undefined, target: PersonId | null | undefined): IntroWith {
  const list = useSyncExternalStore(subscribe, () => (viewer ? cache.get(viewer) : undefined), () => undefined);
  useEffect(() => { if (viewer) void loadOutgoing(viewer); }, [viewer]);
  return target ? introWith(list, target) : null;
}

export const INTRO_WITH_LABEL: Record<Exclude<IntroWith, null>, string> = {
  accepted: 'Introduced ✓',
  pending: 'Request pending',
};
