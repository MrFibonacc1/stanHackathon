'use client';

import { ArrowRight, Check, ExternalLink, Search } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import type { CampaignPlaybook, PlaybookVideo, VideoAnalysis, VideoKind } from '@/lib/api-client';
import { Button } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { EditTemplateList } from '@/components/viral/EditTemplates';
import { CopyButton } from '../bits';
import { KIND_LABEL, cap, duration, quotedText, short, type PlaybookLoad } from './data';
import { VideoDrawer } from './VideoDrawer';

export type ViralTab = 'videos' | 'hooks' | 'templates' | 'works';

/* ---------- shared frame: the proof of what we searched and kept, plus the states ---------- */

/** "Searched: … · 120 found → 96 English → 31 with 100K+ views → 12 on-topic" and what we only show. */
function SearchProof({ p }: { p: CampaignPlaybook }) {
  const f = p.search.funnel;
  const steps = f ? [
    { n: f.found, label: 'found' },
    { n: f.english, label: 'English' },
    { n: f.viral, label: `${short(p.search.minViews)}+ views` },
    { n: f.onTopic, label: typeof f.confirmed === 'number' ? 'on-topic by title' : 'on-topic' },
    ...(typeof f.confirmed === 'number' ? [{ n: f.confirmed, label: 'confirmed by watching' }] : []),
    ...(typeof f.shown === 'number' && f.shown !== (f.confirmed ?? f.onTopic) ? [{ n: f.shown, label: 'top shown' }] : []),
  ] : null;
  return (
    <div className="flex flex-col gap-3 border-b border-border pb-5">
      {p.search.queries.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[12px] text-faint">Searched</span>
          {p.search.queries.map((q) => (
            <span key={q} className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border px-2.5 text-[12.5px]"><Search size={12} aria-hidden className="text-faint" />{q}</span>
          ))}
        </div>
      )}
      {steps && (
        <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]" aria-label="How we filtered">
          {steps.map((s, i) => (
            <li key={s.label} className="flex items-center gap-2">
              {i > 0 && <ArrowRight size={13} aria-hidden className="text-faint" />}
              <span><span className={cn('font-mono tabular-nums', i === steps.length - 1 ? 'font-semibold text-text' : 'text-muted')}>{s.n}</span> <span className="text-muted">{s.label}</span></span>
            </li>
          ))}
        </ol>
      )}
      {p.search.matchSpec?.subject && <p className="line-clamp-2 text-[13px] text-muted" title={p.search.matchSpec.subject}>We only show: <span className="text-text">{p.search.matchSpec.subject}</span></p>}
    </div>
  );
}

function Notice({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 py-10">
      <p className="text-[17px] font-semibold">{title}</p>
      {children && <p className="max-w-[520px] text-[14px] leading-[21px] text-muted">{children}</p>}
      {action}
    </div>
  );
}

/** Loading, error and search states shared by every viral tab. Renders the tab only when there are videos. */
export function PlaybookFrame({ load, retry, children }: { load: PlaybookLoad; retry: () => void; children: (p: CampaignPlaybook) => ReactNode }) {
  if (load.state === 'loading') return <GridSkeleton />;
  if (load.state === 'error') return <Notice title="This didn’t load" action={<Button variant="secondary" size="sm" onClick={retry}>Try again</Button>}>{load.message}</Notice>;
  const p = load.data;
  if (p.status === 'searching') {
    return (
      <div>
        <p className="mb-5 text-[14px] text-muted">Finding viral videos for this campaign… this takes about a minute.</p>
        <GridSkeleton />
      </div>
    );
  }
  if (p.status === 'not_run') return <Notice title="Not searched yet">{p.reason || 'We search for viral videos when a campaign goes live.'}</Notice>;
  if (p.status === 'skipped') return <Notice title="Search didn’t run">{p.reason || 'Video search isn’t set up on this server yet.'}</Notice>;
  if (p.status === 'empty' || p.videos.length === 0) {
    return (
      <div>
        <SearchProof p={p} />
        <Notice title="No videos made the cut">{p.reason ? `${p.reason} ` : ''}We only show English videos with {short(p.search.minViews)}+ views that truly match this campaign.</Notice>
      </div>
    );
  }
  return <div className="flex flex-col gap-6"><SearchProof p={p} />{children(p)}</div>;
}

function GridSkeleton() {
  return (
    <div aria-busy aria-label="Loading" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i}>
          <div className="aspect-video animate-pulse rounded-[12px] bg-surface-2" />
          <div className="mt-3 h-4 w-3/4 animate-pulse rounded bg-surface-2" />
          <div className="mt-2 h-4 w-1/3 animate-pulse rounded bg-surface-2" />
        </div>
      ))}
    </div>
  );
}

/* ---------- Viral videos ---------- */

type Sort = 'speed' | 'views';

export function VideosTab({ p, onAnalysed }: { p: CampaignPlaybook; onAnalysed: (id: string, a: VideoAnalysis) => void }) {
  const [kind, setKind] = useState<VideoKind | 'all'>('all');
  const [sort, setSort] = useState<Sort>('speed');
  const [openId, setOpenId] = useState<string | null>(null);
  const kinds = p.kinds.filter((k) => k.count > 0 && k.kind !== 'other');

  const list = useMemo(() => {
    const l = p.videos.filter((v) => kind === 'all' || v.match?.kind === kind);
    return [...l].sort((a, b) => (sort === 'speed' ? b.viewsPerDay - a.viewsPerDay : (b.video.latestViews ?? 0) - (a.video.latestViews ?? 0)));
  }, [p.videos, kind, sort]);
  // "This exact game" only helps when some videos are about similar games.
  const mixed = p.videos.some((v) => v.match?.product) && p.videos.some((v) => !v.match?.product);
  const open = openId ? p.videos.find((v) => v.video.id === openId) ?? null : null;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kind of video">
          {kinds.length > 0 && (
            <>
              <Pill on={kind === 'all'} onClick={() => setKind('all')}>All <span className="font-mono text-faint">{p.videos.length}</span></Pill>
              {kinds.map((k) => (
                <Pill key={k.kind} on={kind === k.kind} onClick={() => setKind(k.kind)}>{KIND_LABEL[k.kind]} <span className="font-mono text-faint">{k.count}</span></Pill>
              ))}
            </>
          )}
        </div>
        <div className="inline-flex rounded-full border border-border p-0.5" role="group" aria-label="Sort">
          {([['speed', 'Most viral'], ['views', 'Most views']] as const).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={sort === id} onClick={() => setSort(id)}
              className={cn('h-8 rounded-full px-3 text-[13px] font-medium', sort === id ? 'bg-text text-bg' : 'text-muted hover:text-text')}>{label}</button>
          ))}
        </div>
      </div>

      <ul className="mt-5 grid grid-cols-1 gap-x-4 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((v) => <VideoCard key={v.video.id} item={v} showProduct={mixed} onOpen={() => setOpenId(v.video.id)} />)}
      </ul>
      {open && <VideoDrawer item={open} onClose={() => setOpenId(null)} onAnalysed={onAnalysed} />}
    </div>
  );
}

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cn('inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors',
        on ? 'border-text bg-text text-bg [&_.text-faint]:text-bg/60' : 'border-border text-text hover:bg-surface-2')}>
      {children}
    </button>
  );
}

function VideoCard({ item, showProduct, onOpen }: { item: PlaybookVideo; showProduct: boolean; onOpen: () => void }) {
  const v = item.video;
  const len = duration(v.durationSec);
  return (
    <li>
      <button type="button" onClick={onOpen} className="group block w-full text-left">
        <span className="relative block aspect-video overflow-hidden rounded-[12px] bg-surface-2">
          {v.thumbnailUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={v.thumbnailUrl} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
          )}
          {len && <span className="absolute bottom-2 right-2 rounded-[5px] bg-black/75 px-1.5 py-0.5 font-mono text-[11px] text-white">{len}</span>}
          {showProduct && item.match?.product && <span className="absolute left-2 top-2 rounded-[5px] bg-white px-1.5 py-0.5 text-[11px] font-semibold text-black">This exact game</span>}
          {item.analysis && <span className="absolute right-2 top-2 rounded-[5px] bg-black/60 px-1.5 py-0.5 text-[10.5px] text-white/90">Breakdown</span>}
        </span>
        <span className="mt-3 flex items-baseline gap-2">
          <span className="font-mono text-[22px] font-semibold tabular-nums tracking-[-0.02em]">{short(v.latestViews)}</span>
          <span className="text-[13px] text-muted">views</span>
          <span className="ml-auto font-mono text-[13px] tabular-nums text-muted">{short(item.viewsPerDay)}/day</span>
        </span>
        <span className="mt-1 line-clamp-2 text-[14px] leading-[20px] group-hover:underline">{v.title ?? 'Untitled video'}</span>
        <span className="mt-1.5 flex min-w-0 items-center gap-2 whitespace-nowrap text-[12px] text-muted">
          {item.match && item.match.kind !== 'other' && <span className="shrink-0 rounded-full border border-border px-2 py-0.5">{KIND_LABEL[item.match.kind]}</span>}
          {item.match?.watched && <span className="inline-flex shrink-0 items-center gap-1 text-success" title="Our AI watched it and confirmed it matches this campaign"><Check size={12} aria-hidden />Verified</span>}
          {v.creator?.displayName && <span className="truncate">{v.creator.displayName}</span>}
        </span>
      </button>
    </li>
  );
}

/* ---------- Viral hooks ---------- */

export function HooksTab({ p, onOpenVideos }: { p: CampaignPlaybook; onOpenVideos: () => void }) {
  if (p.hooks.length === 0) return <NeedsAnalysis p={p} what="hooks" onOpenVideos={onOpenVideos} />;
  const best = p.hooks[0].avgViews || 1;
  return (
    <ol className="flex flex-col gap-4">
      {p.hooks.map((h, i) => (
        <li key={h.technique} className={cn('rounded-[14px] border p-5', i === 0 ? 'border-accent/50 bg-accent/5' : 'border-border')}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h3 className="flex items-baseline gap-2.5 text-[18px] font-semibold tracking-[-0.01em]">
              <span className="font-mono text-[13px] text-faint">{String(i + 1).padStart(2, '0')}</span>{h.technique}
              {i === 0 && <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-white">Best performing</span>}
            </h3>
            <p className="text-[13px] text-muted"><span className="font-mono text-text">{h.count}</span> {h.count === 1 ? 'video' : 'videos'} · avg <span className="font-mono text-text">{short(h.avgViews)}</span> views</p>
          </div>
          <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden><div className={cn('h-full rounded-full', i === 0 ? 'bg-accent' : 'bg-text/40')} style={{ width: `${Math.max(4, (h.avgViews / best) * 100)}%` }} /></div>
          <ul className="mt-4 grid gap-3 md:grid-cols-2">
            {h.examples.slice(0, 4).map((e) => (
              <li key={e.videoId} className="flex flex-col rounded-[12px] bg-surface-2/70 p-4">
                {(() => {
                  const onScreen = e.firstWords ? null : (e.onScreenText || quotedText(e.onScreen));
                  return (
                    <>
                      <p className="text-[11px] uppercase tracking-[0.06em] text-faint">{e.firstWords ? 'Said' : onScreen ? 'On-screen text' : 'Opening shot'}</p>
                      <blockquote className={cn('mt-1', e.firstWords || onScreen ? 'text-[16px] font-medium leading-[23px]' : 'text-[14px] leading-[20px] text-muted')}>
                        {e.firstWords ? `“${e.firstWords}”` : onScreen ? `“${onScreen}”` : e.onScreen}
                      </blockquote>
                    </>
                  );
                })()}
                {e.delivery && <p className="mt-2 text-[12.5px] text-muted">{cap(e.delivery)}</p>}
                {e.why && <p className="mt-2 text-[13px] leading-[19px]">{e.why}</p>}
                <div className="mt-auto flex flex-wrap items-center gap-3 pt-3">
                  {(e.firstWords || e.onScreenText || quotedText(e.onScreen)) && <CopyButton text={e.firstWords || e.onScreenText || quotedText(e.onScreen) || ''} label="Copy hook" />}
                  <a href={e.url} target="_blank" rel="noreferrer noopener" className="ml-auto inline-flex items-center gap-1 text-[12.5px] text-muted hover:text-text">
                    <span className="font-mono">{short(e.views)}</span> views <ExternalLink size={11} aria-hidden />
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

function NeedsAnalysis({ p, what, onOpenVideos }: { p: CampaignPlaybook; what: string; onOpenVideos: () => void }) {
  return (
    <Notice title={`No ${what} yet`} action={<Button variant="secondary" size="sm" onClick={onOpenVideos}>Open viral videos</Button>}>
      {`${what[0].toUpperCase()}${what.slice(1)} come from videos our AI has watched. ${p.stats.analysed} of ${p.stats.videos} are analysed so far: open a video and press “Analyse this video”.`}
    </Notice>
  );
}

/* ---------- Viral templates ---------- */

export function TemplatesTab({ p, onOpenVideos }: { p: CampaignPlaybook; onOpenVideos: () => void }) {
  if (p.templates.length === 0) return <NeedsAnalysis p={p} what="templates" onOpenVideos={onOpenVideos} />;
  const top = Math.max(...p.templates.map((t) => t.avgViews), 1);
  return (
    <div className="flex flex-col gap-8">
      <div>
        <h3 className="text-[11px] font-medium uppercase tracking-[0.08em] text-faint">Average views by edit</h3>
        <p className="mt-1 text-[12.5px] text-muted">Ranked by views and how many videos use it (×). One-video templates are a weaker signal.</p>
        <ol className="mt-3 flex flex-col gap-2">
          {p.templates.map((t, i) => (
            <li key={t.id} className={cn('grid grid-cols-[minmax(0,200px)_1fr_56px] items-center gap-3 text-[13px]', t.confidence === 'low' && 'text-muted opacity-60')} title={t.confidence === 'low' ? 'Only one video: a weak signal' : undefined}>
              <span className="truncate" title={t.label}>{t.label} <span className="font-mono text-faint">×{t.videos}</span></span>
              <span className="h-2.5 overflow-hidden rounded-full bg-surface-2"><span className={cn('block h-full rounded-full', i === 0 ? 'bg-accent' : 'bg-text/40')} style={{ width: `${Math.max(3, (t.avgViews / top) * 100)}%` }} /></span>
              <span className="text-right font-mono tabular-nums">{short(t.avgViews)}</span>
            </li>
          ))}
        </ol>
      </div>
      <EditTemplateList templates={p.templates.filter((t, i) => i < 3 || t.confidence !== 'low')} limit={p.templates.length} />
    </div>
  );
}

/* ---------- What works ---------- */

export function WorksTab({ p, onOpenVideos }: { p: CampaignPlaybook; onOpenVideos: () => void }) {
  const s = p.stats;
  const tiles: [string, string][] = [
    ['Viral videos', String(s.videos)],
    ['Median views', short(s.medianViews)],
    ['Total views', short(s.totalViews)],
    ['Median length', s.medianLengthSec ? duration(s.medianLengthSec) ?? '–' : '–'],
    ['Cuts per minute', s.avgCutsPerMinute ? String(Math.round(s.avgCutsPerMinute)) : '–'],
    ['Someone talking', s.talking ? `${s.talking.count} of ${s.talking.of}` : typeof s.avgVoices === 'number' ? s.avgVoices.toFixed(1) : '–'],
  ];
  const nothing = p.common.length === 0 && p.triggers.length === 0 && p.takeaways.length === 0;
  return (
    <div className="flex flex-col gap-8">
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[14px] border border-border bg-border sm:grid-cols-3 2xl:grid-cols-6">
        {tiles.map(([k, v]) => (
          <div key={k} className="bg-bg p-4">
            <dt className="truncate text-[11px] uppercase tracking-[0.06em] text-faint">{k}</dt>
            <dd className="mt-1 font-mono text-[24px] font-semibold tabular-nums tracking-[-0.02em]">{v}</dd>
          </div>
        ))}
      </dl>
      {nothing ? <NeedsAnalysis p={p} what="patterns" onOpenVideos={onOpenVideos} /> : (
        <div className="grid gap-8 lg:grid-cols-2">
          {p.common.length > 0 && (
            <Block title="What they have in common">
              <ul className="flex flex-col divide-y divide-border">{p.common.map((c, i) => <li key={i} className="py-2.5 text-[15px] leading-[22px]">{c}</li>)}</ul>
            </Block>
          )}
          {p.triggers.length > 0 && (
            <Block title="Why people share them">
              <ul className="flex flex-col divide-y divide-border">
                {p.triggers.slice(0, 6).map((t) => (
                  <li key={t.trigger} className="flex items-baseline justify-between gap-4 py-2.5 text-[15px]">
                    <span>{t.trigger}</span><span className="font-mono text-[13px] text-muted">{t.count}×</span>
                  </li>
                ))}
              </ul>
            </Block>
          )}
          {p.takeaways.length > 0 && (
            <Block title="Use this in your video">
              <ol className="flex flex-col divide-y divide-border">
                {p.takeaways.slice(0, 6).map((t, i) => <li key={i} className="flex gap-3 py-2.5 text-[15px] leading-[22px]"><span className="font-mono text-[13px] text-faint">{i + 1}</span>{t}</li>)}
              </ol>
            </Block>
          )}
        </div>
      )}
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return <section><h3 className="text-[11px] font-medium uppercase tracking-[0.08em] text-faint">{title}</h3><div className="mt-2">{children}</div></section>;
}
