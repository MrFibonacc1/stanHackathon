'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { readIdentity, type UploaderSummary } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { rememberViewer, useRememberedViewer } from '@/components/shell/viewerMemory';
import { sharedUploaders } from '@/components/shell/uploaders';

export interface ViewerState {
  /** Null until uploaders have loaded, or when no web exists yet. */
  viewerId: PersonId | null;
  viewerName: string;
  uploaders: UploaderSummary[];
  /** The id saved in this browser after an upload, when it is still in the web. */
  myId: PersonId | null;
  status: 'loading' | 'ready' | 'empty' | 'error';
  error: string | null;
  setViewer: (id: PersonId) => void;
  /** Adds the current viewer to a link, so "view as" survives navigation. */
  withViewer: (href: string) => string;
  retry: () => void;
}

/**
 * Who the page is shown for: ?viewer= in the URL, else the last persona picked in this tab, else the identity saved by the upload flow,
 * else the first uploader (the first demo persona). A pick in the sidebar switcher (`weft:viewer`) wins.
 */
export function useViewer(): ViewerState {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const fromUrl = sp.get('viewer')?.trim().toLowerCase() || null;
  // The last persona picked in this tab, for pages reached by links that drop ?viewer=.
  const remembered = useRememberedViewer();

  const [uploaders, setUploaders] = useState<UploaderSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [myId, setMyId] = useState<PersonId | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Set when the sidebar's "view as" switcher changes the viewer (window event `weft:viewer`).
  const [picked, setPicked] = useState<PersonId | null>(null);

  useEffect(() => {
    const onViewer = (e: Event) => {
      const id = (e as CustomEvent<{ id?: string }>).detail?.id;
      if (typeof id === 'string' && id) setPicked(id.trim().toLowerCase());
    };
    window.addEventListener('weft:viewer', onViewer);
    return () => window.removeEventListener('weft:viewer', onViewer);
  }, []);

  useEffect(() => {
    let alive = true;
    sharedUploaders()
      .then((list) => {
        if (!alive) return;
        const me = readIdentity()?.uploaderId ?? null;
        setMyId(me && list.some((u) => u.id === me) ? me : null);
        setUploaders(list);
        setError(null);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : 'Could not load the web.');
      });
    return () => { alive = false; };
  }, [attempt]);

  const viewerId = useMemo<PersonId | null>(() => {
    if (!uploaders || uploaders.length === 0) return null;
    if (picked && uploaders.some((u) => u.id === picked)) return picked;
    if (fromUrl && uploaders.some((u) => u.id === fromUrl)) return fromUrl;
    if (remembered && uploaders.some((u) => u.id === remembered)) return remembered;
    return myId ?? uploaders[0].id;
  }, [uploaders, picked, fromUrl, remembered, myId]);

  const setViewer = useCallback((id: PersonId) => {
    setPicked(id);
    rememberViewer(id);
    const next = new URLSearchParams(sp.toString());
    next.set('viewer', id);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  }, [router, pathname, sp]);

  const withViewer = useCallback((href: string) => {
    if (!viewerId) return href;
    return `${href}${href.includes('?') ? '&' : '?'}viewer=${encodeURIComponent(viewerId)}`;
  }, [viewerId]);

  const retry = useCallback(() => { setError(null); setUploaders(null); setAttempt((n) => n + 1); }, []);

  const status: ViewerState['status'] = error ? 'error' : !uploaders ? 'loading' : uploaders.length === 0 ? 'empty' : 'ready';
  const viewerName = uploaders?.find((u) => u.id === viewerId)?.name ?? '';
  return { viewerId, viewerName, uploaders: uploaders ?? [], myId, status, error, setViewer, withViewer, retry };
}
