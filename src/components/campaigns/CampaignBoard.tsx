'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, type CampaignListItem } from '@/lib/api-client';
import { isFieldId } from '@/lib/taxonomy';
import type { FieldId } from '@/lib/types';
import { AppShell } from '@/components/shell';
import { Badge, Button, ButtonLink, EmptyState } from '@/components/ui';
import { AlertIcon, ArrowRightIcon } from '@/components/ui/icons';
import {
  Meter, Monogram, MegaphoneIcon, NicheChip, PageHeader, PlusIcon, Skeleton, SparkIcon, UsersIcon, cardClass, pageClass,
} from './bits';
import { Modal } from './Modal';
import { NewCampaignForm } from './NewCampaignForm';
import { useViewer } from './useViewer';

function CampaignCard({ item, href }: { item: CampaignListItem; href: string }) {
  const { campaign: c, fit, matchCount } = item;
  return (
    <li className="flex min-w-0">
      <Link
        href={href}
        className={`${cardClass} group flex w-full min-w-0 flex-col p-5 transition-[border-color,box-shadow,transform] duration-150 hover:border-border-strong hover:shadow-[var(--shadow-md)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:p-6`}
      >
        <div className="flex items-center gap-3">
          <Monogram name={c.brand} size={40} tone="square" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px] font-semibold leading-[18px]">{c.brand}</div>
            <div className="mt-0.5 truncate text-[12px] leading-[16px] text-faint">{c.isSeed ? 'Demo campaign' : 'Open campaign'}</div>
          </div>
        </div>
        <div className="mt-4"><NicheChip niche={c.niche} /></div>

        <h2 className="mt-3 text-[20px] font-semibold leading-[26px] tracking-[-0.02em]">{c.title}</h2>
        <p className="mt-2 line-clamp-3 text-[14px] leading-[21px] text-muted">{c.brief}</p>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <span className="font-mono text-[14px] leading-[20px] text-text">{c.reward}</span>
          <Badge tone="accent" className="max-w-full"><SparkIcon size={12} /><span className="min-w-0 truncate">{c.introBonus}</span></Badge>
        </div>

        <div className="mt-auto pt-5">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border pt-4">
            <div className="flex items-center gap-2.5 whitespace-nowrap">
              <span className="text-[12px] text-muted">Your fit</span>
              <Meter value={fit.score} label="Your fit, out of 100" />
            </div>
            <span className="flex items-center gap-1.5 text-[13px] leading-[18px]">
              {matchCount > 0 ? (
                <>
                  <UsersIcon size={15} className="shrink-0 text-muted" />
                  <span className="text-muted">
                    <span className="font-mono font-medium text-text">{matchCount}</span> {matchCount === 1 ? 'person' : 'people'} one friend away
                  </span>
                </>
              ) : (
                <span className="text-faint">No one a friend away yet</span>
              )}
              <ArrowRightIcon className="shrink-0 text-faint transition-[transform,color] duration-150 group-hover:translate-x-0.5 group-hover:text-text" />
            </span>
          </div>
        </div>
      </Link>
    </li>
  );
}

type Load =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; items: CampaignListItem[]; forViewer: string };

export function CampaignBoard() {
  const router = useRouter();
  const viewer = useViewer();
  const { viewerId, status, withViewer } = viewer;
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [posting, setPosting] = useState(false);
  const [postNiche, setPostNiche] = useState<FieldId | undefined>(undefined);

  // `/campaigns?post=1&niche=<FieldId>` opens the post form with that niche (used by Trending).
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('post') !== '1') return;
    const n = sp.get('niche');
    // Reading the URL once on mount; nothing else drives this state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPostNiche(n && isFieldId(n) ? n : undefined);
    setPosting(true);
  }, []);

  // With no web at all the board still lists campaigns; the API falls back by itself.
  const key = status === 'ready' ? viewerId : status === 'empty' ? '' : null;
  useEffect(() => {
    if (key === null) return;
    let alive = true;
    api.campaigns(key)
      .then((items) => { if (alive) setLoad({ state: 'ready', items, forViewer: key }); })
      .catch((err: unknown) => { if (alive) setLoad({ state: 'error', message: err instanceof Error ? err.message : 'Could not load campaigns.' }); });
    return () => { alive = false; };
  }, [key, attempt]);

  const failed = status === 'error' ? viewer.error : load.state === 'error' ? load.message : null;
  const stale = load.state === 'ready' && key !== null && load.forViewer !== key;
  const loading = !failed && (load.state === 'loading' || key === null);
  const retry = () => { setLoad({ state: 'loading' }); if (status === 'error') viewer.retry(); else setAttempt((n) => n + 1); };

  return (
    <AppShell active="campaigns" title="Campaigns">
      <div className={pageClass}>
        <PageHeader
          title="Campaigns"
          sub="Paid work, through a friend. Pick a campaign and we find the collaborator who fits it and is one friend away, name the friend, and draft the intro."
          action={<Button onClick={() => setPosting(true)}><PlusIcon /> Post a campaign</Button>}
        />

        {status === 'empty' && (
          <div className={`${cardClass} mt-8 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between`}>
            <p className="text-[14px] leading-[21px] text-muted">No one has added a web yet, so there is nobody to match you with. Add yours to see who is one friend away.</p>
            <ButtonLink href="/upload" size="sm" className="shrink-0">Build your web</ButtonLink>
          </div>
        )}

        <section aria-label="Open campaigns" aria-busy={loading || stale} className="@container mt-8 sm:mt-10">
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
            <ul className="grid gap-4 @xl:grid-cols-2 @4xl:grid-cols-3" aria-label="Loading campaigns">
              {[0, 1, 2].map((i) => (
                <li key={i} className={`${cardClass} p-6`}>
                  <div className="flex items-center gap-3"><Skeleton className="size-10 rounded-[12px]" /><Skeleton className="h-4 w-28" /></div>
                  <Skeleton className="mt-6 h-6 w-4/5" /><Skeleton className="mt-3 h-14 w-full" /><Skeleton className="mt-8 h-8 w-full" />
                </li>
              ))}
            </ul>
          ) : load.state === 'ready' && load.items.length === 0 ? (
            <EmptyState
              icon={<MegaphoneIcon size={20} />}
              title="No campaigns are open"
              actions={<Button size="sm" onClick={() => setPosting(true)}><PlusIcon /> Post a campaign</Button>}
            >
              Post the first one. It is matched against every web on Weft as soon as you post it.
            </EmptyState>
          ) : load.state === 'ready' ? (
            <ul className={`grid grid-cols-1 gap-4 transition-opacity duration-150 @xl:grid-cols-2 @4xl:grid-cols-3 ${stale ? 'opacity-50' : ''}`}>
              {load.items.map((item) => (
                <CampaignCard key={item.campaign.id} item={item} href={withViewer(`/campaigns/${encodeURIComponent(item.campaign.id)}`)} />
              ))}
            </ul>
          ) : null}
        </section>
      </div>

      {posting && (
        <Modal title="Post a campaign" subtitle="It is matched against every web on Weft as soon as you post it." onClose={() => setPosting(false)} wide>
          <NewCampaignForm
            createdBy={viewerId}
            initialNiche={postNiche}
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
