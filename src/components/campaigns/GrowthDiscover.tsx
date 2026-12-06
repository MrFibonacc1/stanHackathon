'use client';

import { Check, HeartHandshake, Plus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { CAMPAIGN_CATEGORIES, api, type CampaignCategoryId, type GrowthSummary, type ViralVideo } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { Button, Spinner } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { VideoCard } from '@/components/viral/VideoCard';
import { Monogram, cardClass, firstName } from './bits';
import { PLATFORM_LABELS, PlatformIcon, categoryLabel } from './growth';
import { compact } from '@/components/viral/bits';
import { memberToken } from './teamUtil';

/**
 * "Personal growth" tab: creators teaming up to grow each other (no brand, nothing paid), plus
 * videos taking off in that niche to model on.
 */
export function GrowthDiscover({ viewerId, onStart }: { viewerId: PersonId | null; onStart: () => void }) {
  const [list, setList] = useState<GrowthSummary[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [niche, setNiche] = useState<CampaignCategoryId | 'all'>('all');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    api.discoverGrowth(viewerId ?? undefined)
      .then((l) => { if (alive) setList(l); })
      .catch((e: unknown) => { if (alive) setFailed(e instanceof Error ? e.message : 'Could not load growth campaigns.'); });
    return () => { alive = false; };
  }, [viewerId, attempt]);

  const niches = useMemo(() => [...new Set((list ?? []).map((g) => g.category))], [list]);
  const shown = (list ?? []).filter((g) => niche === 'all' || g.category === niche);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-border p-4">
        <p className="flex min-w-0 items-start gap-3 text-[14px] leading-[21px] text-muted">
          <HeartHandshake size={20} aria-hidden className="mt-0.5 shrink-0 text-accent" />
          <span><span className="font-medium text-text">No brand, nothing paid.</span> Creators team up to grow each other’s audience, with videos that are taking off to model on.</span>
        </p>
        {viewerId && <Button size="sm" onClick={onStart}><Plus size={15} aria-hidden />Start one</Button>}
      </div>

      {niches.length > 1 && (
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Niche">
          <Chip on={niche === 'all'} onClick={() => setNiche('all')}>All</Chip>
          {niches.map((n) => <Chip key={n} on={niche === n} onClick={() => setNiche(n)}>{categoryLabel(n)}</Chip>)}
        </div>
      )}

      {failed ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-[14px] text-muted">{failed}</p>
          <Button size="sm" variant="secondary" onClick={() => { setFailed(null); setList(null); setAttempt((n) => n + 1); }}>Try again</Button>
        </div>
      ) : !list ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-56 animate-pulse rounded-[16px] bg-surface-2" />)}</div>
      ) : shown.length === 0 ? (
        <div className={cn(cardClass, 'flex flex-col items-start gap-2 p-6')}>
          <p className="text-[16px] font-semibold">No growth campaigns yet</p>
          <p className="text-[14px] text-muted">Start one: pick a niche and we match you with people one friend away to grow with.</p>
          {viewerId && <Button size="sm" className="mt-1" onClick={onStart}><Plus size={15} aria-hidden />Start a growth campaign</Button>}
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((g) => <GrowthCard key={g.id} g={g} viewerId={viewerId} onChanged={() => setAttempt((n) => n + 1)} />)}
        </ul>
      )}

      <ModelVideos niche={niche === 'all' ? niches[0] : niche} />
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cn('h-9 shrink-0 rounded-full border px-3.5 text-[13px] font-medium', on ? 'border-text bg-text text-bg' : 'border-border text-text hover:bg-surface-2')}>
      {children}
    </button>
  );
}

function GrowthCard({ g, viewerId, onChanged }: { g: GrowthSummary; viewerId: PersonId | null; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const href = `/campaigns/grow/${encodeURIComponent(g.id)}`;
  const people = g.members.length ? g.members : [g.owner];
  const open = Math.max(0, Math.min(4 - people.length, g.openSpots));

  const accept = async () => {
    if (!viewerId) return;
    setBusy(true);
    setErr(null);
    try {
      const group = await api.campaignGroup(g.id, viewerId);
      const inv = group.invitesForMe[0];
      if (!inv) throw new Error('This invite is no longer open.');
      await api.respondToGroup(g.id, { viewer: viewerId, token: memberToken(viewerId), groupId: inv.groupId, accept: true });
      onChanged();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not accept.');
      setBusy(false);
    }
  };

  return (
    <li className={cn(cardClass, 'flex flex-col p-5')}>
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-full bg-accent/10 px-2.5 py-1 text-[12px] font-medium text-accent">{categoryLabel(g.category)}</span>
        <span className="text-[12px] text-muted">Unpaid · grow together</span>
      </div>
      <Link href={href} className="mt-3 block">
        <h3 className="line-clamp-2 text-[17px] font-semibold leading-[23px] hover:underline">{g.goal || `Grow in ${categoryLabel(g.category)}`}</h3>
      </Link>
      <p className="mt-1 text-[13px] text-muted">
        Started by {g.mine ? 'you' : firstName(g.owner.name)}
        {typeof g.followerGoal === 'number' && g.followerGoal > 0 ? ` · goal ${compact(g.followerGoal)} followers` : ''}
      </p>
      {g.platforms.length > 0 && (
        <div className="mt-2 flex items-center gap-2 text-muted" aria-label={`Platforms: ${g.platforms.map((p) => PLATFORM_LABELS[p]).join(', ')}`}>
          {g.platforms.map((p) => <span key={p} title={PLATFORM_LABELS[p]}><PlatformIcon platform={p} size={15} /></span>)}
        </div>
      )}

      <div className="mt-4 flex items-center gap-2" aria-label={`${people.length} in the group, ${open} open`}>
        {people.slice(0, 4).map((p) => <span key={p.id} title={p.name}><Monogram name={p.name} size={34} /></span>)}
        {Array.from({ length: open }, (_, i) => (
          <span key={i} aria-hidden className="grid size-[34px] place-items-center rounded-full border-2 border-dashed border-border text-faint"><Plus size={13} /></span>
        ))}
        <span className="ml-1 text-[12px] text-muted">{open} open</span>
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
        {g.invited ? (
          <>
            <Button size="sm" onClick={accept} disabled={busy}>{busy ? <Spinner size={13} /> : <Check size={14} aria-hidden />}Accept invite</Button>
            <Link href={href} className="text-[13px] text-muted hover:text-text">See it first</Link>
          </>
        ) : (
          <Link href={href} className="inline-flex h-9 items-center rounded-full border border-border px-4 text-[13px] font-medium hover:bg-surface-2">
            {g.mine ? 'Open yours' : g.joined ? 'Open' : 'View'}
          </Link>
        )}
        {(g.mine || g.joined) && <span className="ml-auto text-[12px] text-success">{g.mine ? 'Yours' : 'You’re in'}</span>}
      </div>
      {err && <p role="alert" className="mt-2 text-[12.5px] text-danger">{err}</p>}
    </li>
  );
}

/** Short videos taking off in this niche, to model a collab on. */
function ModelVideos({ niche }: { niche?: CampaignCategoryId }) {
  const [videos, setVideos] = useState<ViralVideo[] | null>(null);
  const [now] = useState(() => Date.now());
  useEffect(() => {
    let alive = true;
    api.viralFeed({ niche, shortsOnly: true, sort: 'score', limit: 8 })
      .then((f) => { if (alive) setVideos(f.videos); })
      .catch(() => { if (alive) setVideos([]); });
    return () => { alive = false; };
  }, [niche]);
  if (!videos || videos.length === 0) return null;
  const label = niche ? CAMPAIGN_CATEGORIES.find((c) => c.id === niche)?.label ?? niche : null;
  return (
    <section aria-labelledby="model-videos">
      <h2 id="model-videos" className="text-[20px] font-semibold tracking-[-0.02em]">Videos to model on{label ? ` in ${label}` : ''}</h2>
      <p className="mt-1 text-[13px] text-muted">Short videos taking off right now. Make your own version together.</p>
      <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {videos.map((v) => <VideoCard key={v.id} video={v} now={now} compactCard />)}
      </ul>
    </section>
  );
}
