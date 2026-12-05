'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, type CampaignListItem } from '@/lib/api-client';
import { Button, ButtonLink } from '@/components/ui/Button';
import { AlertIcon, ArrowRightIcon } from '@/components/ui/icons';
import { CampaignsNav } from './CampaignsNav';
import { Meter, NicheChip, Skeleton, Stat } from './bits';
import { Modal } from './Modal';
import { NewCampaignForm } from './NewCampaignForm';
import { useViewer } from './useViewer';

function CampaignCard({ item, href }: { item: CampaignListItem; href: string }) {
  const { campaign: c, fit, matchCount } = item;
  return (
    <li className="flex">
      <Link
        href={href}
        className="panel group flex w-full flex-col p-5 transition-colors duration-[160ms] hover:border-faint sm:p-6"
      >
        <div className="flex items-center justify-between gap-3">
          <span className="label-caps truncate">{c.brand}</span>
          <NicheChip niche={c.niche} />
        </div>
        <h2 className="font-display mt-4 text-[26px] leading-[30px] tracking-[-0.01em]">{c.title}</h2>
        <p className="mt-3 line-clamp-3 text-muted">{c.brief}</p>
        <div className="mt-6 grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-2">
          <Stat label="Reward">{c.reward}</Stat>
          <Stat label="Intro bonus">{c.introBonus}</Stat>
        </div>
        <div className="mt-auto pt-4">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-t border-border pt-4">
          <div>
            <div className="label-caps mb-2">Your fit</div>
            <Meter value={fit.score} label="Your fit, out of 100" />
          </div>
          <p className="flex items-center gap-2 text-[13px] leading-[18px]">
            {matchCount > 0 ? (
              <>
                <span className="num text-[20px] leading-none text-text">{matchCount}</span>
                <span className="text-muted">{matchCount === 1 ? 'person' : 'people'} one friend away</span>
              </>
            ) : (
              <span className="text-muted">No one a friend away yet</span>
            )}
            <ArrowRightIcon className="text-muted transition-transform duration-[160ms] group-hover:translate-x-0.5 group-hover:text-text" />
          </p>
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
    <>
      <CampaignsNav viewer={viewer} />
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 pb-16 pt-10 md:px-6 md:pb-[72px] md:pt-16 lg:px-[72px]">
        <header className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="num text-[12px] tracking-[0.08em] text-muted">CAMPAIGNS</p>
            <h1 className="font-display mt-4 max-w-[720px] text-[40px] leading-[44px] tracking-[-0.015em] md:text-[56px] md:leading-[60px]">
              Paid work, <em>through</em> a friend.
            </h1>
            <p className="mt-4 max-w-[560px] text-[17px] leading-[26px] text-muted">
              Pick a campaign. We find the collaborator who fits it and is one friend away, name the friend, and draft the
              intro. Brands pay a bonus when that is how you met.
            </p>
          </div>
          <Button variant="ghost" onClick={() => setPosting(true)} className="shrink-0 self-start md:self-auto">Post a campaign</Button>
        </header>

        {status === 'empty' && (
          <div className="panel mt-10 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-muted">No one has added a web yet, so there is nobody to match you with. Add yours to see who is one friend away.</p>
            <ButtonLink href="/upload" size="sm" className="shrink-0">Build your web</ButtonLink>
          </div>
        )}

        <section aria-label="Open campaigns" aria-busy={loading || stale} className="mt-10">
          {failed ? (
            <div role="alert" className="panel flex flex-col items-start gap-4 p-6">
              <p className="flex items-start gap-2 text-danger"><AlertIcon className="mt-[3px] shrink-0" />{failed}</p>
              <Button variant="ghost" size="sm" onClick={retry}>Try again</Button>
            </div>
          ) : loading ? (
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label="Loading campaigns">
              {[0, 1, 2].map((i) => (
                <li key={i} className="panel p-6">
                  <Skeleton className="h-4 w-24" /><Skeleton className="mt-5 h-8 w-4/5" /><Skeleton className="mt-4 h-16 w-full" /><Skeleton className="mt-8 h-10 w-full" />
                </li>
              ))}
            </ul>
          ) : load.state === 'ready' && load.items.length === 0 ? (
            <div className="panel flex flex-col items-start gap-4 p-6">
              <p className="text-muted">No campaigns are open right now. Post the first one.</p>
              <Button size="sm" onClick={() => setPosting(true)}>Post a campaign</Button>
            </div>
          ) : load.state === 'ready' ? (
            <ul className={`grid gap-4 transition-opacity duration-[160ms] md:grid-cols-2 xl:grid-cols-3 ${stale ? 'opacity-50' : ''}`}>
              {load.items.map((item) => (
                <CampaignCard key={item.campaign.id} item={item} href={withViewer(`/campaigns/${encodeURIComponent(item.campaign.id)}`)} />
              ))}
            </ul>
          ) : null}
        </section>
      </main>

      {posting && (
        <Modal title="Post a campaign" subtitle="It is matched against every web on Weft as soon as you post it." onClose={() => setPosting(false)} wide>
          <NewCampaignForm
            createdBy={viewerId}
            onCancel={() => setPosting(false)}
            onCreated={(c) => router.push(withViewer(`/campaigns/${encodeURIComponent(c.id)}`))}
          />
        </Modal>
      )}
    </>
  );
}

export function CampaignsFallback() {
  return (
    <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 pt-24 md:px-6 lg:px-[72px]" aria-busy>
      <Skeleton className="h-4 w-24" /><Skeleton className="mt-5 h-12 w-2/3 max-w-[520px]" /><Skeleton className="mt-10 h-64 w-full" />
    </main>
  );
}
