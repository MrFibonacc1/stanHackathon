'use client';

import { Check, HeartHandshake, MapPin, Plus, Search, SlidersHorizontal, Users, Wifi, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CAMPAIGN_CATEGORIES, api, type CampaignCategoryId, type GrowthDiscoverFilter, type GrowthSummary, type ViralVideo } from '@/lib/api-client';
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
  const [where, setWhere] = useState<'any' | 'near' | 'online' | 'in_person'>('any');
  const [open, setOpen] = useState(false);
  const [sameSchool, setSameSchool] = useState(false);
  const [sameCompany, setSameCompany] = useState(false);
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => { const t = window.setTimeout(() => setQuery(q.trim()), 350); return () => window.clearTimeout(t); }, [q]);

  const filter: GrowthDiscoverFilter = useMemo(() => ({
    ...(niche !== 'all' ? { category: niche } : {}),
    ...(where === 'near' ? { near: true } : where === 'online' || where === 'in_person' ? { meet: where } : {}),
    ...(open ? { open: true } : {}),
    ...(sameSchool ? { school: true } : {}),
    ...(sameCompany ? { company: true } : {}),
    ...(query ? { q: query } : {}),
  }), [niche, where, open, sameSchool, sameCompany, query]);

  useEffect(() => {
    let alive = true;
    api.discoverGrowth(viewerId ?? undefined, filter)
      .then((l) => { if (alive) { setList(l); setFailed(null); } })
      .catch((e: unknown) => { if (alive) setFailed(e instanceof Error ? e.message : 'Could not load growth campaigns.'); });
    return () => { alive = false; };
  }, [viewerId, filter, attempt]);

  const shown = list ?? [];
  const filtered = niche !== 'all' || where !== 'any' || open || sameSchool || sameCompany || !!query;
  const clear = () => { setNiche('all'); setWhere('any'); setOpen(false); setSameSchool(false); setSameCompany(false); setQ(''); };

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-border p-4">
        <p className="flex min-w-0 items-start gap-3 text-[14px] leading-[21px] text-muted">
          <HeartHandshake size={20} aria-hidden className="mt-0.5 shrink-0 text-accent" />
          <span><span className="font-medium text-text">No brand, nothing paid.</span> Creators team up to grow each other’s audience, with videos that are taking off to model on.</span>
        </p>
        {viewerId && <Button size="sm" onClick={onStart}><Plus size={15} aria-hidden />Start one</Button>}
      </div>

      <div className="flex items-center gap-2">
        <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full border border-border px-3.5 focus-within:border-accent sm:max-w-[360px]">
          <Search size={15} aria-hidden className="text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search goals and plans" className="min-w-0 flex-1 bg-transparent text-[14px] outline-none" aria-label="Search growth campaigns" />
        </label>
        <GrowthFilters
          value={{ where, open, sameSchool, sameCompany, niche }}
          onChange={(v) => { setWhere(v.where); setOpen(v.open); setSameSchool(v.sameSchool); setSameCompany(v.sameCompany); setNiche(v.niche); }}
        />
      </div>

      {failed ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-[14px] text-muted">{failed}</p>
          <Button size="sm" variant="secondary" onClick={() => { setFailed(null); setList(null); setAttempt((n) => n + 1); }}>Try again</Button>
        </div>
      ) : !list ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-56 animate-pulse rounded-[16px] bg-surface-2" />)}</div>
      ) : shown.length === 0 ? (
        <div className={cn(cardClass, 'flex flex-col items-start gap-2 p-6')}>
          <p className="text-[16px] font-semibold">{filtered ? 'Nothing matches these filters' : 'No growth campaigns yet'}</p>
          <p className="text-[14px] text-muted">{filtered ? 'Try fewer filters, or start one yourself.' : 'Start one: pick a niche and we match you with people one friend away to grow with.'}</p>
          {filtered && <Button size="sm" variant="secondary" onClick={clear}>Clear filters</Button>}
          {viewerId && <Button size="sm" className="mt-1" onClick={onStart}><Plus size={15} aria-hidden />Start a growth campaign</Button>}
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((g) => <GrowthCard key={g.id} g={g} viewerId={viewerId} onChanged={() => setAttempt((n) => n + 1)} />)}
        </ul>
      )}

      <ModelVideos niche={niche === 'all' ? shown[0]?.category : niche} />
    </div>
  );
}


function GrowthCard({ g, viewerId, onChanged }: { g: GrowthSummary; viewerId: PersonId | null; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const href = `/campaigns/grow/${encodeURIComponent(g.id)}`;
  const people = g.members.length ? g.members : [g.owner];
  const open = Math.max(0, Math.min(4 - people.length, g.openSpots));

  const askToJoin = async () => {
    if (!viewerId) return;
    setBusy(true); setErr(null);
    try { await api.requestToJoin(g.id, { viewer: viewerId, token: memberToken(viewerId) }); onChanged(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not ask.'); }
    finally { setBusy(false); }
  };
  const cancelAsk = async () => {
    if (!viewerId) return;
    setBusy(true); setErr(null);
    try { await api.cancelJoinRequest(g.id, { viewer: viewerId, token: memberToken(viewerId) }); onChanged(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not cancel.'); }
    finally { setBusy(false); }
  };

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
      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted">
        <span className="inline-flex items-center gap-1">{g.meet === 'online' ? <Wifi size={13} aria-hidden /> : <MapPin size={13} aria-hidden />}{g.meet === 'online' ? 'Online' : g.meet === 'in_person' ? 'In person' : 'Online or in person'}{g.meet !== 'online' && g.city ? ` · ${g.city}` : ''}</span>
        {g.nearYou && <span className="rounded-full bg-success/12 px-2 py-0.5 text-[11.5px] font-medium text-success">Near you</span>}
        {g.shared.slice(0, 2).map((x) => <span key={x} className="rounded-full bg-accent/10 px-2 py-0.5 text-[11.5px] font-medium text-accent">{x}</span>)}
      </p>
      {g.plan && <p className="mt-2 line-clamp-2 text-[13px] leading-[19px]">{g.plan}</p>}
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
        {people.slice(0, 4).map((p) => <span key={p.id} title={p.name}><Monogram name={p.name} person={p} size={34} /></span>)}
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
        ) : g.mine || g.joined ? (
          <Link href={href} className="inline-flex h-9 items-center rounded-full border border-border px-4 text-[13px] font-medium hover:bg-surface-2">
            {g.mine ? 'Open yours' : 'Open'}
          </Link>
        ) : (
          <>
            {g.requested ? (
              <span className="inline-flex h-9 items-center gap-1.5 text-[13px] text-muted"><Check size={14} aria-hidden className="text-success" />Requested
                <button type="button" onClick={cancelAsk} disabled={busy} className="ml-1 text-text underline-offset-2 hover:underline">Cancel</button>
              </span>
            ) : (
              <Button size="sm" onClick={askToJoin} disabled={busy || open === 0 || !viewerId}>{busy ? <Spinner size={13} /> : <Plus size={14} aria-hidden />}{open === 0 ? 'Full' : 'Ask to join'}</Button>
            )}
            <Link href={href} className="text-[13px] text-muted hover:text-text">View</Link>
          </>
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

/* ---------- one Filters button, everything inside ---------- */

type Where = 'any' | 'near' | 'online' | 'in_person';
interface Filters { where: Where; open: boolean; sameSchool: boolean; sameCompany: boolean; niche: CampaignCategoryId | 'all' }
const WHERE: { id: Where; label: string; Icon: typeof MapPin | null }[] = [
  { id: 'any', label: 'Anywhere', Icon: null }, { id: 'near', label: 'My area', Icon: MapPin }, { id: 'online', label: 'Online', Icon: Wifi }, { id: 'in_person', label: 'In person', Icon: Users },
];
const NONE: Filters = { where: 'any', open: false, sameSchool: false, sameCompany: false, niche: 'all' };

function GrowthFilters({ value, onChange }: { value: Filters; onChange: (v: Filters) => void }) {
  const [show, setShow] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const count = (value.where !== 'any' ? 1 : 0) + (value.open ? 1 : 0) + (value.sameSchool ? 1 : 0) + (value.sameCompany ? 1 : 0) + (value.niche !== 'all' ? 1 : 0);
  const set = (p: Partial<Filters>) => onChange({ ...value, ...p });

  useEffect(() => {
    if (!show) return;
    const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setShow(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setShow(false); };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [show]);

  return (
    <div ref={box} className="relative shrink-0">
      <button type="button" onClick={() => setShow((o) => !o)} aria-expanded={show} aria-haspopup="dialog"
        className={cn('inline-flex h-10 items-center gap-2 rounded-full border px-4 text-[14px] font-medium transition-colors',
          count ? 'border-accent/60 bg-accent/10 text-accent' : 'border-border hover:bg-surface-2')}>
        <SlidersHorizontal size={15} aria-hidden />Filters
        {count > 0 && <span className="grid size-5 place-items-center rounded-full bg-accent text-[11px] font-semibold text-white">{count}</span>}
      </button>
      {show && (
        <div role="dialog" aria-label="Filters"
          className="absolute right-0 top-12 z-50 w-[min(380px,calc(100vw-32px))] rounded-[18px] border border-border bg-surface p-4 shadow-md animate-[fade_140ms_ease-out_both] max-sm:fixed max-sm:inset-x-3 max-sm:bottom-3 max-sm:top-auto max-sm:w-auto max-sm:max-h-[80vh] max-sm:overflow-y-auto">
          <div className="flex items-center justify-between">
            <p className="text-[15px] font-semibold">Filters</p>
            <button type="button" onClick={() => setShow(false)} aria-label="Close" className="grid size-8 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text"><X size={16} /></button>
          </div>

          <p className="mb-2 mt-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">Where</p>
          <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Where">
            {WHERE.map(({ id, label, Icon }) => (
              <button key={id} type="button" role="radio" aria-checked={value.where === id} onClick={() => set({ where: id })}
                className={cn('flex h-10 items-center gap-2 rounded-[12px] border px-3 text-[13.5px] font-medium', value.where === id ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted hover:text-text')}>
                {Icon && <Icon size={14} aria-hidden />}{label}
              </button>
            ))}
          </div>

          <p className="mb-1 mt-4 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">Show only</p>
          <Switch on={value.open} onChange={(v) => set({ open: v })} label="Has open spots" />
          <Switch on={value.sameSchool} onChange={(v) => set({ sameSchool: v })} label="Same school as me" />
          <Switch on={value.sameCompany} onChange={(v) => set({ sameCompany: v })} label="Same company as me" />

          <p className="mb-2 mt-4 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">Niche</p>
          <div className="flex flex-wrap gap-1.5">
            {[{ id: 'all' as const, label: 'All niches' }, ...CAMPAIGN_CATEGORIES].map((c) => (
              <button key={c.id} type="button" aria-pressed={value.niche === c.id} onClick={() => set({ niche: c.id })}
                className={cn('h-8 rounded-full border px-3 text-[12.5px] font-medium', value.niche === c.id ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted hover:text-text')}>
                {c.label}
              </button>
            ))}
          </div>

          <div className="mt-5 flex items-center justify-between border-t border-border pt-3">
            <button type="button" onClick={() => onChange(NONE)} disabled={!count} className="text-[13px] font-medium text-muted hover:text-text disabled:opacity-40">Clear all</button>
            <Button size="sm" onClick={() => setShow(false)}>Done</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-2">
      <span className="text-[14px]">{label}</span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className="relative h-[22px] w-[38px] shrink-0 rounded-full bg-surface-3 transition-colors peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
        <span className={cn('absolute left-[3px] top-[3px] size-4 rounded-full bg-white shadow transition-transform', on && 'translate-x-4')} />
      </span>
    </label>
  );
}
