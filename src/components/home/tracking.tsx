'use client';

import { BadgeCheck, Link2, Plus, Radio, RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiError, api, type TrackedPlatform, type TrackedVideo, type TrackingPlatformInfo } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { Badge, Button, IconButton, Spinner, cn } from '@/components/ui';
import { AlertIcon } from '@/components/ui/icons';
import { PLATFORMS } from '@/components/viral/bits';
import { Sparkline } from './charts';
import { compact, timeAgo, tokenFor } from './data';

/* ---------- platform helpers ---------- */

/** Which platform a pasted link is from (client-side guess; the server decides). */
export function platformOf(url: string): TrackedPlatform | null {
  const u = url.trim().toLowerCase();
  if (/(^|\/\/|\.)(youtube\.com|youtu\.be)\b/.test(u)) return 'youtube';
  if (/(^|\/\/|\.)tiktok\.com\b/.test(u)) return 'tiktok';
  if (/(^|\/\/|\.)(instagram\.com|instagr\.am)\b/.test(u)) return 'instagram';
  return null;
}

const DEFAULT_PLATFORMS: TrackingPlatformInfo[] = [
  { platform: 'youtube', live: true, note: 'Live views from YouTube.' },
  { platform: 'tiktok', live: false, note: 'TikTok is coming soon.' },
  { platform: 'instagram', live: false, note: 'Instagram is coming soon.' },
];

/** "YouTube · live", "TikTok · soon" chips. */
export function PlatformChips({ platforms }: { platforms: TrackingPlatformInfo[] }) {
  const list = platforms.length > 0 ? platforms : DEFAULT_PLATFORMS;
  return (
    <ul className="flex flex-wrap items-center gap-1.5" aria-label="Platforms">
      {list.map((p) => {
        const meta = PLATFORMS[p.platform];
        return (
          <li key={p.platform} title={p.note}>
            <Badge tone={p.live ? 'neutral' : 'outline'} className={cn(!p.live && 'opacity-80')}>
              <meta.Icon size={13} style={{ color: p.live ? meta.color : undefined }} />
              <span className={p.live ? 'text-text' : 'text-muted'}>{meta.label}</span>
              <span className={cn('text-[11px]', p.live ? 'text-success' : 'text-faint')}>{p.live ? 'live' : 'soon'}</span>
            </Badge>
          </li>
        );
      })}
    </ul>
  );
}

/** Small green "live" marker for views read from the platform. */
export function LiveDot({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 text-[11px] font-medium text-success', className)} title="Live views from your tracked video">
      <span aria-hidden className="size-1.5 rounded-full bg-success" />
      live
    </span>
  );
}

/* ---------- data ---------- */

export type TrackedLoad =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; videos: TrackedVideo[]; platforms: TrackingPlatformInfo[] };

const errText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** The viewer's tracked videos plus add / remove / refresh. `onChange` runs after any change (e.g. reload the dashboard). */
export function useTracked(viewerId: PersonId | null, onChange?: () => void) {
  const [load, setLoad] = useState<TrackedLoad>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshNote, setRefreshNote] = useState<string | null>(null);

  useEffect(() => {
    if (!viewerId) return;
    let alive = true;
    api.trackedVideos(viewerId, tokenFor(viewerId))
      .then((r) => { if (alive) setLoad({ state: 'ready', videos: r.videos, platforms: r.platforms }); })
      .catch((e: unknown) => { if (alive) setLoad({ state: 'error', message: errText(e, 'Could not load your videos.') }); });
    return () => { alive = false; };
  }, [viewerId, attempt]);

  const retry = useCallback(() => { setLoad({ state: 'loading' }); setAttempt((n) => n + 1); }, []);

  const add = useCallback(async (url: string, campaignId?: string): Promise<TrackedVideo> => {
    if (!viewerId) throw new Error('Pick who you are first.');
    const v = await api.trackVideo({ viewer: viewerId, token: tokenFor(viewerId), url, campaignId });
    setLoad((s) => (s.state === 'ready' ? { ...s, videos: [v, ...s.videos.filter((x) => x.id !== v.id)] } : s));
    onChange?.();
    return v;
  }, [viewerId, onChange]);

  const remove = useCallback(async (id: string) => {
    if (!viewerId) return;
    await api.untrackVideo({ viewer: viewerId, token: tokenFor(viewerId), id });
    setLoad((s) => (s.state === 'ready' ? { ...s, videos: s.videos.filter((x) => x.id !== id) } : s));
    onChange?.();
  }, [viewerId, onChange]);

  const refresh = useCallback(async () => {
    if (!viewerId || refreshing) return;
    setRefreshing(true);
    setRefreshNote(null);
    try {
      const r = await api.refreshTracked({ viewer: viewerId, token: tokenFor(viewerId) });
      setLoad((s) => (s.state === 'ready' ? { ...s, videos: r.videos } : s));
      setRefreshNote(r.refreshed === 0 ? 'Already up to date. Each video updates at most every 10 minutes.' : null);
      if (r.refreshed > 0) onChange?.();
    } catch (e) {
      setRefreshNote(errText(e, 'Could not refresh right now.'));
    } finally {
      setRefreshing(false);
    }
  }, [viewerId, refreshing, onChange]);

  return { load, retry, add, remove, refresh, refreshing, refreshNote };
}

/** Newest check time across the videos. */
export function lastChecked(videos: TrackedVideo[]): string | null {
  let best: string | null = null;
  for (const v of videos) if (v.lastCheckedAt && (!best || v.lastCheckedAt > best)) best = v.lastCheckedAt;
  return best;
}

/* ---------- add form ---------- */

function addError(e: unknown, url: string): string {
  const p = platformOf(url);
  if (p === 'tiktok' || p === 'instagram' || (e instanceof ApiError && e.status === 501)) {
    return `${PLATFORMS[p ?? 'tiktok'].label} tracking is coming soon. Add a YouTube link for now.`;
  }
  return errText(e, 'Could not add that video.');
}

/**
 * "Add a video link" input. With `campaigns`, shows an optional campaign picker;
 * with `campaignId`, the video is added for that campaign.
 */
export function AddVideoForm({
  onAdd, campaigns, campaignId, compactLayout = false,
}: {
  onAdd: (url: string, campaignId?: string) => Promise<unknown>;
  campaigns?: { id: string; title: string }[];
  campaignId?: string;
  compactLayout?: boolean;
}) {
  const [url, setUrl] = useState('');
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'error' | 'soon' | 'ok'; text: string } | null>(null);

  const guess = platformOf(url);
  const soon = guess === 'tiktok' || guess === 'instagram';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const link = url.trim();
    if (!link || busy) return;
    if (soon) {
      setMsg({ tone: 'soon', text: `${PLATFORMS[guess].label} tracking is coming soon. Add a YouTube link for now.` });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      await onAdd(link, campaignId ?? (pick || undefined));
      setUrl('');
      setMsg({ tone: 'ok', text: 'Added. Views update on their own.' });
    } catch (err) {
      const text = addError(err, link);
      setMsg({ tone: /coming soon/i.test(text) ? 'soon' : 'error', text });
    } finally {
      setBusy(false);
    }
  };

  const showPicker = !campaignId && campaigns && campaigns.length > 0;
  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <label htmlFor={campaignId ? `add-video-${campaignId}` : 'add-video'} className="text-[13px] font-medium text-text">
        Add a video link
      </label>
      <div className={cn('flex flex-col gap-2', !compactLayout && 'md:flex-row')}>
        <div className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-surface px-3 transition-[border-color,box-shadow] duration-[160ms] hover:border-border-strong focus-within:border-accent focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_30%,transparent)]">
          <Link2 size={15} className="shrink-0 text-faint" aria-hidden />
          <input
            id={campaignId ? `add-video-${campaignId}` : 'add-video'}
            type="url"
            inputMode="url"
            value={url}
            onChange={(e) => { setUrl(e.target.value); if (msg?.tone !== 'ok') setMsg(null); }}
            placeholder="https://youtube.com/shorts/..."
            className="w-full min-w-0 bg-transparent text-[14px] text-text outline-none placeholder:text-faint"
            autoComplete="off"
          />
        </div>
        {showPicker && (
          <select
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            aria-label="Campaign (optional)"
            className="h-10 min-w-0 rounded-md border border-border bg-surface px-2.5 text-[14px] text-text outline-none hover:border-border-strong focus-visible:border-accent md:w-[200px]"
          >
            <option value="">No campaign</option>
            {campaigns.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
        )}
        <Button type="submit" size="md" variant="primary" disabled={!url.trim() || busy} className="h-10">
          {busy ? <Spinner size={14} /> : <Plus size={15} aria-hidden />}
          {busy ? 'Adding' : 'Add'}
        </Button>
      </div>
      {msg ? (
        <p
          role={msg.tone === 'error' ? 'alert' : 'status'}
          className={cn('flex items-start gap-1.5 text-[12.5px] leading-[18px]', msg.tone === 'error' ? 'text-danger' : msg.tone === 'ok' ? 'text-success' : 'text-muted')}
        >
          {msg.tone === 'error' && <AlertIcon size={14} className="mt-px shrink-0" />}
          {msg.text}
        </p>
      ) : soon ? (
        <p className="text-[12.5px] leading-[18px] text-muted">{PLATFORMS[guess].label} tracking is coming soon. YouTube works now.</p>
      ) : (
        <p className="text-[12.5px] leading-[18px] text-faint">YouTube videos and Shorts. TikTok and Instagram soon.</p>
      )}
    </form>
  );
}

/* ---------- one video ---------- */

function Thumb({ v }: { v: TrackedVideo }) {
  const [broken, setBroken] = useState(false);
  const meta = PLATFORMS[v.platform];
  const Box = v.demo ? 'span' : 'a';
  return (
    <Box {...(v.demo ? {} : { href: v.url, target: '_blank', rel: 'noreferrer', 'aria-label': `Open ${v.title ?? 'video'}` })} className="relative block aspect-video w-[104px] shrink-0 overflow-hidden rounded-md bg-surface-2">
      {v.thumbnailUrl && !broken ? (
        // Remote thumbnails: a plain img with a fallback avoids configuring image hosts.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={v.thumbnailUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="absolute inset-0 size-full object-cover" />
      ) : (
        <span className="absolute inset-0 grid place-items-center" style={{ color: meta.color }}><meta.Icon size={20} /></span>
      )}
    </Box>
  );
}

export function VerifiedBadge() {
  return (
    <span className="inline-flex items-center gap-1 text-[12px] font-medium text-success" title="This video is on the YouTube channel you connected">
      <BadgeCheck size={13} aria-hidden /> Your channel
    </span>
  );
}

export function VideoRow({ v, campaignTitle, onRemove }: { v: TrackedVideo; campaignTitle?: string; onRemove?: (id: string) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const views = v.snapshots.map((s) => s.views).filter((n): n is number => typeof n === 'number');
  const remove = async () => {
    if (!onRemove || busy) return;
    setBusy(true);
    setErr(null);
    try { await onRemove(v.id); } catch (e) { setErr(errText(e, 'Could not remove it.')); setBusy(false); }
  };
  return (
    <li className="flex items-center gap-3 py-3">
      <Thumb v={v} />
      <div className="min-w-0 flex-1">
        {v.demo ? (
          <p className="line-clamp-2 text-[14px] font-medium leading-[19px] text-text">{v.title || 'Demo video'}</p>
        ) : (
          <a href={v.url} target="_blank" rel="noreferrer" className="line-clamp-2 text-[14px] font-medium leading-[19px] text-text hover:text-accent hover:underline">
            {v.title || v.url}
          </a>
        )}
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-muted">
          {v.channelTitle && <span className="truncate">{v.channelTitle}</span>}
          {v.demo && <span className="rounded-full bg-surface-2 px-2 py-px text-[11px] font-semibold text-muted">Demo</span>}
          {v.verified && <VerifiedBadge />}
          {campaignTitle && <span className="truncate text-faint">· {campaignTitle}</span>}
        </div>
        {v.error && <p className="mt-0.5 text-[12px] text-warning">{v.error}</p>}
        {err && <p role="alert" className="mt-0.5 text-[12px] text-danger">{err}</p>}
      </div>
      <div className="hidden shrink-0 sm:block">
        <Sparkline values={views} width={72} height={26} label={`Views over time, now ${v.views ?? 0}`} />
      </div>
      <div className="w-[64px] shrink-0 text-right">
        <div className="num text-[15px] font-semibold text-text">{typeof v.views === 'number' ? compact(v.views) : '-'}</div>
        <div className="text-[11.5px] text-faint">views</div>
      </div>
      {onRemove && !v.demo && (
        <IconButton label="Stop tracking" size="sm" onClick={remove} disabled={busy}>
          {busy ? <Spinner size={14} /> : <Trash2 size={15} />}
        </IconButton>
      )}
    </li>
  );
}

/** One "Refresh" button with "updated X ago". */
export function RefreshControl({ videos, refreshing, onRefresh, note }: { videos: TrackedVideo[]; refreshing: boolean; onRefresh: () => void; note: string | null }) {
  const last = lastChecked(videos);
  return (
    <div className="flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-3">
      <Button variant="secondary" size="sm" onClick={onRefresh} disabled={refreshing || videos.length === 0}>
        <RefreshCw size={14} aria-hidden className={cn(refreshing && 'animate-spin')} />
        {refreshing ? 'Refreshing' : 'Refresh'}
      </Button>
      <span className="flex items-center gap-1.5 text-[12.5px] text-faint">
        <Radio size={13} aria-hidden className="text-success" />
        {last ? `Updated ${timeAgo(last)}` : 'Not checked yet'}
      </span>
      {note && <span role="status" className="text-[12.5px] text-muted">{note}</span>}
    </div>
  );
}
