'use client';

import { CircleCheck, Video, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, type ConnectedChannel, type CreatorDashboard } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { Button, Card, Spinner, cn } from '@/components/ui';
import { AlertIcon } from '@/components/ui/icons';
import { useAccount } from '@/components/account/useAccount';
import { YouTubeGlyph } from '@/components/viral/bits';
import { compact } from './data';
import { AddVideoForm, PlatformChips, RefreshControl, VideoRow, useTracked } from './tracking';

/* ---------- toast for ?connected / ?connect_error ---------- */

type ToastMsg = { tone: 'ok' | 'error'; text: string };

function friendlyConnectError(raw: string): string {
  if (/not set up/i.test(raw)) return 'Connecting YouTube is not set up yet. You can still add video links.';
  return raw || 'Connecting YouTube did not finish. Please try again.';
}

/** Reads ?connected=youtube or ?connect_error= once, shows a toast, and removes them from the URL. */
export function ConnectToast({ onConnected }: { onConnected?: () => void }) {
  const [toast, setToast] = useState<ToastMsg | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    const ok = url.searchParams.get('connected');
    const err = url.searchParams.get('connect_error');
    if (!ok && err === null) return;
    url.searchParams.delete('connected');
    url.searchParams.delete('connect_error');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    // Shown after mount: the query is only readable in the browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToast(ok === 'youtube' ? { tone: 'ok', text: 'YouTube connected. Videos on your channel now show "Your channel".' } : { tone: 'error', text: friendlyConnectError(err ?? '') });
    if (ok === 'youtube') onConnected?.();
  }, [onConnected]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 7000);
    return () => window.clearTimeout(t);
  }, [toast]);

  if (!toast) return null;
  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex justify-center sm:inset-x-auto sm:right-6 sm:bottom-6">
      <div
        role={toast.tone === 'error' ? 'alert' : 'status'}
        className="pointer-events-auto flex max-w-[420px] items-start gap-2.5 rounded-lg border border-border bg-surface px-4 py-3 text-[14px] leading-[20px] text-text shadow-lg"
      >
        {toast.tone === 'ok' ? <CircleCheck size={17} className="mt-px shrink-0 text-success" aria-hidden /> : <AlertIcon size={17} className="mt-px shrink-0 text-warning" />}
        <span className="min-w-0 flex-1">{toast.text}</span>
        <button type="button" onClick={() => setToast(null)} aria-label="Close" className="-mr-1 shrink-0 rounded-sm p-0.5 text-muted hover:bg-surface-2 hover:text-text">
          <X size={15} />
        </button>
      </div>
    </div>
  );
}

/* ---------- Connect YouTube ---------- */

function ChannelChip({ ch, onDisconnect, busy }: { ch: ConnectedChannel; onDisconnect: () => void; busy: boolean }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className="flex max-w-full items-center gap-2 rounded-pill border border-border bg-surface py-1 pl-1 pr-1.5 shadow-sm">
      {ch.avatarUrl && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={ch.avatarUrl} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="size-6 rounded-full object-cover" />
      ) : (
        <span className="grid size-6 place-items-center rounded-full bg-surface-2 text-danger"><YouTubeGlyph size={14} /></span>
      )}
      <span className="min-w-0 max-w-[180px] truncate text-[13px] font-medium text-text" title={ch.handle ?? ch.title}>{ch.title}</span>
      {typeof ch.subscribers === 'number' && <span className="num whitespace-nowrap text-[12px] text-muted">{compact(ch.subscribers)} subs</span>}
      <button
        type="button"
        onClick={onDisconnect}
        disabled={busy}
        className="ml-0.5 rounded-pill px-2 py-0.5 text-[12px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-danger disabled:text-faint"
      >
        {busy ? 'Disconnecting' : 'Disconnect'}
      </button>
    </div>
  );
}

export function ConnectYoutube({ onChange }: { onChange?: () => void }) {
  const account = useAccount();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (account.state === 'loading') return <Spinner size={14} />;
  const ch = account.state === 'ready' ? account.account.connections?.youtube : undefined;

  const disconnect = async () => {
    setBusy(true);
    setErr(null);
    try {
      account.set(await api.disconnectYoutube());
      onChange?.();
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : 'Could not disconnect.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
      {ch ? (
        <ChannelChip ch={ch} onDisconnect={disconnect} busy={busy} />
      ) : (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => { window.location.href = api.connectYoutubeUrl('/home'); }}
          title="Sign in with Google (read-only) to prove the channel is yours"
        >
          <YouTubeGlyph size={15} className="text-danger" />
          Connect YouTube
        </Button>
      )}
      {err && <span role="alert" className="text-[12px] text-danger">{err}</span>}
    </div>
  );
}

/* ---------- the card ---------- */

export function VideosCard({ d, viewerId, onChange }: { d: CreatorDashboard; viewerId: PersonId; onChange: () => void }) {
  const t = useTracked(viewerId, onChange);
  const campaigns = d.campaigns.filter((c) => !c.demo).map((c) => ({ id: c.campaignId, title: c.title }));
  const titles = new Map(campaigns.map((c) => [c.id, c.title]));
  const videos = t.load.state === 'ready' ? t.load.videos : [];
  const platforms = t.load.state === 'ready' ? t.load.platforms : [];
  const views = videos.reduce((s, v) => s + (v.views ?? 0), 0);
  const mine = videos.filter((v) => v.verified).length;
  const { retry } = t;

  return (
    <Card id="videos" className="scroll-mt-6">
      <div className="mb-4 flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.01em] text-text">
            <span className="text-muted [&_svg]:size-[17px]"><Video /></span>
            Your videos
          </h2>
          <ConnectYoutube onChange={() => { retry(); onChange(); }} />
        </div>
        <PlatformChips platforms={platforms} />
      </div>

      <AddVideoForm onAdd={t.add} campaigns={campaigns} />

      <div className="mt-5">
        {t.load.state === 'loading' ? (
          <div className="flex flex-col gap-3">
            {[0, 1].map((i) => <div key={i} className="h-[58px] animate-pulse rounded-md bg-surface-2" />)}
          </div>
        ) : t.load.state === 'error' ? (
          <p role="alert" className="flex flex-wrap items-center gap-2 text-[14px] text-danger">
            <AlertIcon size={15} /> {t.load.message}
            <button type="button" onClick={retry} className="font-medium text-accent hover:underline">Try again</button>
          </p>
        ) : videos.length === 0 ? (
          <p className="rounded-md bg-surface-2/60 px-4 py-6 text-center text-[14px] text-muted">
            No videos yet. Paste a YouTube link to watch its views here.
          </p>
        ) : (
          <>
            <p className="mb-1 text-[12.5px] text-muted">
              <span className="num font-medium text-text">{videos.length}</span> {videos.length === 1 ? 'video' : 'videos'} ·{' '}
              <span className="num font-medium text-text">{compact(views)}</span> views
              {mine > 0 && <> · <span className="num font-medium text-text">{mine}</span> on your channel</>}
            </p>
            <ul className={cn('divide-y divide-border border-t border-border')}>
              {videos.map((v) => (
                <VideoRow key={v.id} v={v} campaignTitle={v.campaignId ? titles.get(v.campaignId) ?? 'Campaign' : undefined} onRemove={t.remove} />
              ))}
            </ul>
          </>
        )}
      </div>

      <div className="mt-4 border-t border-border pt-4">
        {videos.some((v) => !v.demo) && <RefreshControl videos={videos.filter((v) => !v.demo)} refreshing={t.refreshing} onRefresh={t.refresh} note={t.refreshNote} />}
      </div>
    </Card>
  );
}
