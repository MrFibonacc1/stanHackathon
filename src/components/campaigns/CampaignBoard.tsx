'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, type Campaign, type CampaignCategoryId, type CampaignListItem } from '@/lib/api-client';
import { isFieldId } from '@/lib/taxonomy';
import { AppShell } from '@/components/shell';
import { Button, ButtonLink, EmptyState } from '@/components/ui';
import { AlertIcon } from '@/components/ui/icons';
import { MegaphoneIcon, PageHeader, PlusIcon, Skeleton, UsersIcon, cardClass, pageClass } from './bits';
import {
  categoryForField, featuredOf, isCategoryId, groupCampaigns, itemMatches, money, queryTokens, type GroupKey,
} from './discoverData';
import { CardSkeleton, CollabStrip, DiscoverCard, HeroCarousel, Row, SearchPill } from './Discover';
import { GrowBanner, MyGrowthRow, growthHref } from './growth';
import { GrowthForm } from './GrowthForm';
import { Modal } from './Modal';
import { GrowthDiscover } from './GrowthDiscover';
import { NewCampaignForm } from './NewCampaignForm';
import { useViewer } from './useViewer';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

type Load =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; items: CampaignListItem[]; forViewer: string; at: number };

function rowSub(count: number, left: number | null, people: number): string {
  return [
    plural(count, 'live campaign'),
    left !== null ? `${money(left)} left` : null,
    people > 0 ? (people >= 30 ? '30 top matches' : plural(people, 'good match', 'good matches')) : null,
  ].filter(Boolean).join(' · ');
}

export function CampaignBoard() {
  const router = useRouter();
  const viewer = useViewer();
  const { viewerId, status, withViewer } = viewer;
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [posting, setPosting] = useState(false);
  const [postCategory, setPostCategory] = useState<CampaignCategoryId | undefined>(undefined);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<GroupKey | null>(null);
  const [growing, setGrowing] = useState(false);
  const [tab, setTab] = useState<'brand' | 'growth'>('brand');
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tab') === 'growth') void Promise.resolve().then(() => setTab('growth'));
  }, []);
  const pickTab = (t: 'brand' | 'growth') => {
    setTab(t);
    const url = new URL(window.location.href);
    if (t === 'growth') url.searchParams.set('tab', 'growth'); else url.searchParams.delete('tab');
    window.history.replaceState(window.history.state, '', url.toString());
  };

  // `/campaigns?post=1&niche=<FieldId>` (or `&category=<id>`) opens the post form preselected (used by Trending).
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    // `/campaigns?grow=1` (or `/campaigns/grow`) opens the growth form. Reading the URL once on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (sp.get('grow') === '1') setGrowing(true);
    if (sp.get('post') !== '1') return;
    const cat = sp.get('category');
    const n = sp.get('niche');
    // Reading the URL once on mount; nothing else drives this state.
    setPostCategory(cat && isCategoryId(cat) ? cat : n && isFieldId(n) ? categoryForField(n) : n && isCategoryId(n) ? n : undefined);
    setPosting(true);
  }, []);

  // With no web at all the board still lists campaigns; the API falls back by itself.
  const key = status === 'ready' ? viewerId : status === 'empty' ? '' : null;
  useEffect(() => {
    if (key === null) return;
    let alive = true;
    // Show the last list for this viewer at once (this tab), then refresh it.
    const ck = `weft.campaigns.${key}`;
    try {
      const raw = window.sessionStorage.getItem(ck);
      const hit = raw ? (JSON.parse(raw) as { items: CampaignListItem[]; at: number }) : null;
      if (hit?.items?.length) void Promise.resolve().then(() => { if (alive) setLoad((cur) => (cur.state === 'ready' && cur.forViewer === key ? cur : { state: 'ready', items: hit.items, forViewer: key, at: hit.at })); });
    } catch { /* storage blocked or bad json */ }
    api.campaigns(key)
      .then((items) => {
        if (!alive) return;
        const at = Date.now();
        setLoad({ state: 'ready', items, forViewer: key, at });
        try { window.sessionStorage.setItem(ck, JSON.stringify({ items, at })); } catch { /* full or blocked */ }
      })
      .catch((err: unknown) => { if (alive) setLoad((cur) => (cur.state === 'ready' && cur.forViewer === key ? cur : { state: 'error', message: err instanceof Error ? err.message : 'Could not load campaigns.' })); });
    return () => { alive = false; };
  }, [key, attempt]);

  const failed = status === 'error' ? viewer.error : load.state === 'error' ? load.message : null;
  const stale = load.state === 'ready' && key !== null && load.forViewer !== key;
  const loading = !failed && (load.state === 'loading' || key === null);
  const retry = () => { setLoad({ state: 'loading' }); if (status === 'error') viewer.retry(); else setAttempt((n) => n + 1); };

  const items = useMemo(() => (load.state === 'ready' ? load.items : []), [load]);
  const now = load.state === 'ready' ? load.at : 0;
  const groups = useMemo(() => groupCampaigns(items), [items]);
  const tokens = queryTokens(query);
  const searching = tokens.length > 0;
  const shown = useMemo(() => groups
    .map((g) => {
      const labelHit = searching && tokens.every((t) => g.label.toLowerCase().includes(t) || String(g.key).includes(t));
      if (labelHit) return g;
      // Recount the row (budget left, people) for just the campaigns that match.
      const hits = g.items.filter((it) => itemMatches(tokens, it, g.label));
      return hits.length === g.items.length ? g : { ...g, ...groupCampaigns(hits)[0], items: hits };
    })
    .filter((g) => g.items.length > 0),
  // tokens is derived from query
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [groups, query]);
  const hero = useMemo(() => featuredOf(items), [items]);
  const easiest = useMemo(() => (items.length >= 6 ? [...items].filter((i) => i.matchCount > 0).sort((a, b) => b.matchCount - a.matchCount).slice(0, 8) : []), [items]);
  const hrefFor = useCallback((c: Campaign) => withViewer(`/campaigns/${encodeURIComponent(c.id)}`), [withViewer]);
  const collabViewer = status === 'ready' ? viewerId : null;

  const jump = () => {
    const first = shown[0];
    if (!first) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(`row-${first.key}`)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  };

  const totalLeft = groups.some((g) => g.left !== null) ? groups.reduce((s, g) => s + (g.left ?? 0), 0) : null;

  return (
    <AppShell active="campaigns" title="Campaigns">
      <div className={pageClass}>
        <PageHeader
          title="Discover campaigns"
          sub={load.state === 'ready' && items.length > 0
            ? <>Brand work, made better with a friend. {rowSub(items.length, totalLeft, 0)}, each with people one friend away who fit it.</>
            : 'Brand work, made better with a friend. Every campaign shows who fits it and is one friend away.'}
          action={
            <div className="flex flex-wrap gap-2">
              {status === 'ready' && viewerId && (
                <Button variant="secondary" onClick={() => setGrowing(true)}><UsersIcon /> Grow with a collab</Button>
              )}
              <Button onClick={() => setPosting(true)}><PlusIcon /> Post a campaign</Button>
            </div>
          }
        />

        <div role="tablist" aria-label="Kind of campaign" className="mt-6 flex gap-1 border-b border-border">
          {([['brand', 'Brand campaigns'], ['growth', 'Personal growth']] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => pickTab(id)}
              className={`relative -mb-px h-11 px-3 text-[14px] font-medium ${tab === id ? 'text-text' : 'text-muted hover:text-text'}`}>
              {label}
              {tab === id && <span aria-hidden className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-text" />}
            </button>
          ))}
        </div>

        {tab === 'growth' && <div className="mt-6"><GrowthDiscover viewerId={status === 'ready' ? viewerId : null} onStart={() => setGrowing(true)} /></div>}

        {tab === 'brand' && (<>
        {status === 'empty' && (
          <div className={`${cardClass} mt-8 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between`}>
            <p className="text-[14px] leading-[21px] text-muted">No one has added a web yet, so there is nobody to match you with. Add yours to see who is one friend away.</p>
            <ButtonLink href="/upload" size="sm" className="shrink-0">Build your web</ButtonLink>
          </div>
        )}

        <div aria-busy={loading || stale} className="mt-8 sm:mt-10">
          {failed ? (
            <div role="alert">
              <EmptyState
                icon={<AlertIcon size={20} />}
                title="Campaigns did not load"
                actions={<Button variant="secondary" size="sm" onClick={retry}>Try again</Button>}
              >
                {failed}
              </EmptyState>
            </div>
          ) : loading ? (
            <div aria-label="Loading campaigns">
              <Skeleton className="h-[440px] w-full !rounded-[24px] sm:h-[360px] xl:h-[380px]" />
              {[0, 1].map((r) => (
                <div key={r} className="mt-12">
                  <Skeleton className="h-7 w-56" /><Skeleton className="mt-2 h-4 w-72 max-w-full" />
                  <ul className="mt-5 flex gap-4 overflow-hidden">{[0, 1, 2].map((i) => <CardSkeleton key={i} />)}</ul>
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={<MegaphoneIcon size={20} />}
              title="No campaigns are open"
              actions={<Button size="sm" onClick={() => setPosting(true)}><PlusIcon /> Post a campaign</Button>}
            >
              Post the first one. It is matched against every web on Stan Campaigns as soon as you post it.
            </EmptyState>
          ) : (
            <div className={`flex flex-col gap-12 transition-opacity duration-150 sm:gap-14 ${stale ? 'opacity-50' : ''}`}>
              {!searching && <HeroCarousel items={hero} hrefFor={hrefFor} now={now} />}

              {!searching && collabViewer && (
                <div className="flex flex-col gap-6">
                  <GrowBanner onStart={() => setGrowing(true)} />
                  <MyGrowthRow viewer={collabViewer} />
                </div>
              )}

              {!searching && easiest.length > 0 && (
                <Row id="row-easiest" title="Easiest to start" sub="The most people one friend away who fit">
                  {easiest.map((it) => <DiscoverCard key={it.campaign.id} item={it} href={hrefFor(it.campaign)} now={now} />)}
                </Row>
              )}

              {shown.length === 0 ? (
                <EmptyState
                  icon={<MegaphoneIcon size={20} />}
                  title="No campaigns match"
                  actions={<Button variant="secondary" size="sm" onClick={() => setQuery('')}>Clear search</Button>}
                >
                  Nothing matches &ldquo;{query.trim()}&rdquo;. Try a niche like {groups.slice(0, 3).map((g) => g.label.toLowerCase()).join(', ')}.
                </EmptyState>
              ) : shown.map((g, gi) => {
                const open = expanded === g.key;
                return (
                  <Row
                    key={g.key}
                    id={`row-${g.key}`}
                    title={`${g.label} campaigns`}
                    sub={rowSub(g.items.length, g.left, g.people)}
                    band={gi === 0 && !searching ? g.key : undefined}
                    canExpand={g.items.length > 2}
                    expanded={open}
                    onToggle={() => setExpanded(open ? null : g.key)}
                    gridChildren={g.items.map((it) => <DiscoverCard key={it.campaign.id} item={it} href={hrefFor(it.campaign)} now={now} wide />)}
                    after={collabViewer ? <CollabStrip viewer={collabViewer} group={g.key} items={g.items} withViewer={withViewer} /> : null}
                  >
                    {g.items.map((it) => <DiscoverCard key={it.campaign.id} item={it} href={hrefFor(it.campaign)} now={now} />)}
                  </Row>
                );
              })}
            </div>
          )}
        </div>

        {load.state === 'ready' && items.length > 0 && !failed && (
          <SearchPill value={query} onChange={setQuery} onSubmit={jump} suggestions={groups.map((g) => g.label)} />
        )}
        </>)}
      </div>

      {growing && viewerId && (
        <Modal
          title="Grow with a collab"
          subtitle="We match you with the creators who fit you best and hand you ideas you can film together."
          onClose={() => setGrowing(false)}
          wide
        >
          <GrowthForm
            viewer={viewerId}
            onCancel={() => setGrowing(false)}
            onCreated={(g) => router.push(growthHref(g.id, viewerId))}
          />
        </Modal>
      )}

      {posting && (
        <Modal title="Post a campaign" subtitle="It is matched against every web on Stan Campaigns as soon as you post it." onClose={() => setPosting(false)} wide>
          <NewCampaignForm
            createdBy={viewerId}
            initialCategory={postCategory}
            onCancel={() => setPosting(false)}
            onCreated={(c) => router.push(withViewer(`/campaigns/${encodeURIComponent(c.id)}`))}
          />
        </Modal>
      )}
    </AppShell>
  );
}

/**
 * Suspense fallback. On the dynamic detail route the shell cannot render before the request
 * (it reads the pathname), so `bare` skips it there.
 */
export function CampaignsFallback({ bare = false }: { bare?: boolean }) {
  const body = (
    <div className={pageClass} aria-busy>
      <Skeleton className="h-12 w-2/3 max-w-[420px]" /><Skeleton className="mt-4 h-5 w-full max-w-[560px]" />
      <div className="mt-10 grid gap-4 md:grid-cols-2">
        <Skeleton className="h-64 w-full rounded-[16px]" /><Skeleton className="h-64 w-full rounded-[16px]" />
      </div>
    </div>
  );
  if (bare) return <div className="min-h-dvh bg-bg px-4 pt-10 md:px-10">{body}</div>;
  return <AppShell active="campaigns" title="Campaigns">{body}</AppShell>;
}
