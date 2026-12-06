'use client';

import { Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { AdvertiserSession, BrandAnalytics } from '@/lib/api-client';
import { Avatar, Card, EmptyState } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import {
  BrandFrame, BrandTitle, Loaded, NoViews, SortHead, VideoTile, tableClass, theadClass, thClass, useSelectedBrand, videoGridClass, type BrandVideo,
} from './analytics';
import { compact } from './session';

/* ---------- /brand/creators ---------- */

type CreatorSort = 'views' | 'credit' | 'videos';

export function BrandCreators() {
  return <BrandFrame active="creators" title="Creators">{(s) => <CreatorsPage session={s} />}</BrandFrame>;
}

function CreatorsPage({ session }: { session: AdvertiserSession }) {
  const { stats: { res, retry }, picker } = useSelectedBrand(session);
  const [sort, setSort] = useState<CreatorSort>('views');
  return (
    <>
      <BrandTitle title="Creators" sub="Everyone working on any of your campaigns. Sort by views or by credit score." />
      <div className="mt-6">{picker}</div>
      <div className="mt-6">
        <Loaded res={res} retry={retry}>
          {(a) => <CreatorsTable a={a} sort={sort} onSort={setSort} />}
        </Loaded>
      </div>
    </>
  );
}

function CreatorsTable({ a, sort, onSort }: { a: BrandAnalytics; sort: CreatorSort; onSort: (s: CreatorSort) => void }) {
  const rows = useMemo(() => {
    const key = (r: BrandAnalytics['creators'][number]) => (sort === 'credit' ? r.creditScore : sort === 'videos' ? r.videos : r.views);
    return [...a.creators].sort((x, y) => key(y) - key(x) || y.views - x.views);
  }, [a.creators, sort]);

  if (rows.length === 0) {
    return (
      <Card>
        <EmptyState icon={<Users />} title="No creators yet">Creators who join your campaigns from their Campaigns board show up here.</EmptyState>
      </Card>
    );
  }
  return (
    <Card padded={false} className="overflow-x-auto">
      <table className={tableClass}>
        <thead className={theadClass}>
          <tr>
            <th scope="col" className={thClass}>Creator</th>
            <th scope="col" className={thClass}>Personality type</th>
            <SortHead id="credit" label="Credit score" sort={sort} onSort={onSort} className="text-right" />
            <th scope="col" className={cn(thClass, 'text-right')}>Campaigns</th>
            <SortHead id="videos" label="Videos" sort={sort} onSort={onSort} className="text-right" />
            <SortHead id="views" label="Views" sort={sort} onSort={onSort} className="text-right" />
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((r) => (
            <tr key={r.person.id}>
              <td className="px-3 py-3">
                <span className="flex items-center gap-2.5">
                  <Avatar name={r.person.name} person={r.person} size={28} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{r.person.name}</span>
                    {(r.person.position || r.person.company) && (
                      <span className="block max-w-[240px] truncate text-[12px] text-muted">{r.person.position || r.person.company}</span>
                    )}
                  </span>
                </span>
              </td>
              <td className="px-3 py-3 text-muted">{r.archetype ?? '–'}</td>
              <td className="num px-3 py-3 text-right">{r.creditScore}</td>
              <td className="num px-3 py-3 text-right">{r.campaigns}</td>
              <td className="num px-3 py-3 text-right">{r.videos}</td>
              <td className="num px-3 py-3 text-right font-medium">{compact(r.views)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

/* ---------- /brand/videos ---------- */

type VideoSort = 'views' | 'likes' | 'newest';
const VIDEO_SORTS: { id: VideoSort; label: string }[] = [
  { id: 'views', label: 'Most views' }, { id: 'likes', label: 'Most likes' }, { id: 'newest', label: 'Newest' },
];

export function BrandVideos() {
  return <BrandFrame active="videos" title="Videos">{(s) => <VideosPage session={s} />}</BrandFrame>;
}

function VideosPage({ session }: { session: AdvertiserSession }) {
  const { stats: { res, retry }, picker } = useSelectedBrand(session);
  const [sort, setSort] = useState<VideoSort>('views');
  return (
    <>
      <BrandTitle title="Videos" sub="Every video creators added for your campaigns, with live views and likes." />
      <div className="mt-6">{picker}</div>
      <div className="mt-6">
        <Loaded res={res} retry={retry}>
          {(a) => <VideoGrid a={a} sort={sort} onSort={setSort} />}
        </Loaded>
      </div>
    </>
  );
}

function VideoGrid({ a, sort, onSort }: { a: BrandAnalytics; sort: VideoSort; onSort: (s: VideoSort) => void }) {
  const videos = useMemo(() => {
    const all: BrandVideo[] = a.campaigns.flatMap((c) => c.videos.map((v) => ({ ...v, campaignTitle: c.campaign.title })));
    const time = (v: BrandVideo) => Date.parse(v.publishedAt ?? v.addedAt) || 0;
    const key = (v: BrandVideo) => (sort === 'likes' ? v.likes ?? 0 : sort === 'newest' ? time(v) : v.views ?? 0);
    return all.sort((x, y) => key(y) - key(x));
  }, [a.campaigns, sort]);

  if (videos.length === 0) return <Card><NoViews /></Card>;
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div role="radiogroup" aria-label="Sort videos" className="inline-flex h-9 items-center rounded-pill bg-surface-2 p-0.5">
          {VIDEO_SORTS.map((o) => (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={sort === o.id}
              onClick={() => onSort(o.id)}
              className={cn(
                'h-8 rounded-pill px-3 text-[13px] transition-[background-color,color,box-shadow] duration-150',
                sort === o.id ? 'bg-surface font-medium text-text shadow-sm dark:bg-surface-3' : 'text-muted hover:text-text',
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
        <span className="ml-auto text-[13px] text-muted">{videos.length} video{videos.length === 1 ? '' : 's'}</span>
      </div>
      <ul className={videoGridClass}>{videos.map((v) => <VideoTile key={v.id} video={v} />)}</ul>
    </>
  );
}
