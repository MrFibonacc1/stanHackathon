'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api, type CampaignPlaybook, type VideoAnalysis, type VideoKind } from '@/lib/api-client';

export type PlaybookLoad =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; data: CampaignPlaybook };

/** The campaign's virality playbook. While the search runs, looks again every 10 s (reads only) for up to 3 minutes. */
export function usePlaybook(campaignId: string) {
  const [load, setLoad] = useState<PlaybookLoad>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const polls = useRef(0);

  useEffect(() => {
    let alive = true;
    api.campaignPlaybook(campaignId)
      .then((data) => { if (alive) setLoad({ state: 'ready', data }); })
      .catch((err: unknown) => {
        if (!alive) return;
        setLoad({ state: 'error', message: err instanceof ApiError && err.status === 404 ? 'No playbook for this campaign yet.' : err instanceof Error ? err.message : 'Could not load the viral playbook.' });
      });
    return () => { alive = false; };
  }, [campaignId, attempt]);

  const searching = load.state === 'ready' && load.data.status === 'searching';
  useEffect(() => {
    if (!searching || polls.current >= 18) return;
    const t = window.setTimeout(() => { polls.current += 1; setAttempt((n) => n + 1); }, 10_000);
    return () => window.clearTimeout(t);
  }, [searching, load]);

  const retry = useCallback(() => { setLoad({ state: 'loading' }); setAttempt((n) => n + 1); }, []);
  /** Puts a fresh analysis on its video without reloading the page. */
  const setAnalysis = useCallback((videoId: string, analysis: VideoAnalysis) => {
    setLoad((cur) => cur.state !== 'ready' ? cur : {
      state: 'ready',
      data: { ...cur.data, videos: cur.data.videos.map((v) => (v.video.id === videoId ? { ...v, analysis } : v)) },
    });
  }, []);

  return { load, retry, setAnalysis };
}

export const KIND_LABEL: Record<VideoKind, string> = {
  gameplay: 'Gameplay',
  funny_moments: 'Funny moments',
  reaction: 'Reaction',
  challenge: 'Challenge',
  tutorial: 'Tutorial',
  review: 'Review',
  skit: 'Skit',
  showcase: 'Showcase',
  story: 'Story',
  other: 'Other',
};

/** 8.9M, 487K, 950. */
export function short(n: number | null | undefined): string {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '–';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 100_000 ? 0 : 1).replace(/\.0$/, '')}K`;
  return String(Math.round(n));
}

export function duration(sec?: number | null): string | null {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec <= 0) return null;
  const m = Math.floor(sec / 60), s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** YouTube id from a ViralVideo id ("youtube:abc123"). */
export function ytIdOf(videoId: string): string | undefined {
  return videoId.match(/^youtube:([\w-]{6,})$/)?.[1];
}

/** "1:23" or "01:02:03" → seconds. */
export function stampSeconds(stamp?: string): number | undefined {
  if (!stamp) return undefined;
  const parts = stamp.split(':').map(Number);
  if (parts.some((p) => !Number.isFinite(p))) return undefined;
  return parts.reduce((t, p) => t * 60 + p, 0);
}

export function ytAt(ytId: string | undefined, stamp?: string): string | undefined {
  const s = stampSeconds(stamp);
  return ytId && s !== undefined ? `https://www.youtube.com/watch?v=${ytId}&t=${s}s` : undefined;
}

/** The exact words of an on-screen text hook, pulled from a description like "Top text: 'Every match…' while …". */
export function quotedText(desc?: string): string | null {
  if (!desc) return null;
  const m = desc.match(/[‘'“"]([^'’"”]{6,140})[’'”"]/);
  return m ? m[1].trim() : null;
}

/** "full-screen footage" → "Full-screen footage". */
export const cap = (t?: string | null) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : '');
