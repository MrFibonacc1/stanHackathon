'use client';

import { ArrowRight, Check, ChevronDown, ExternalLink, Search } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import type { CampaignPlaybook, EditTemplateStats, PlaybookVideo, VideoAnalysis, VideoKind } from '@/lib/api-client';
import { Button } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { CopyButton } from '../bits';
import { KIND_LABEL, cap, duration, quotedText, short, ytAt, ytIdOf, type PlaybookLoad } from './data';
import { VideoDrawer } from './VideoDrawer';

export type ViralTab = 'videos' | 'hooks' | 'templates' | 'works';

/* ---------- shared frame: the proof of what we searched and kept, plus the states ---------- */

/** One quiet line ("24 viral videos, picked from 150 found") that opens to show the searches, the filter steps and the rule. */
function SearchProof({ p }: { p: CampaignPlaybook }) {
  const [open, setOpen] = useState(false);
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
    <div className="border-b border-border pb-4">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex w-full flex-wrap items-center gap-x-2 gap-y-1 text-left text-[13px] text-muted hover:text-text">
        <span><Check size={14} aria-hidden className="mr-1.5 inline -translate-y-px text-success" /><span className="font-mono text-text">{p.videos.length}</span> viral videos{f ? <>, picked from <span className="font-mono text-text">{f.found}</span> found</> : ''}. English, {short(p.search.minViews)}+ views, about this game.</span>
        <span className="inline-flex items-center gap-0.5 font-medium text-text underline-offset-4 hover:underline">How we picked <ChevronDown size={14} aria-hidden className={cn('transition-transform', open && 'rotate-180')} /></span>
      </button>
      {open && (
        <div className="mt-4 flex flex-col gap-3">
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
              {steps.map((st, i) => (
                <li key={st.label} className="flex items-center gap-2">
                  {i > 0 && <ArrowRight size={13} aria-hidden className="text-faint" />}
                  <span><span className={cn('font-mono tabular-nums', i === steps.length - 1 ? 'font-semibold text-text' : 'text-muted')}>{st.n}</span> <span className="text-muted">{st.label}</span></span>
                </li>
              ))}
            </ol>
          )}
          {p.search.matchSpec?.subject && <p className="text-[13px] text-muted">We only show: <span className="text-text">{p.search.matchSpec.subject}</span></p>}
        </div>
      )}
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
  const [platform, setPlatform] = useState<'all' | 'youtube' | 'tiktok'>('all');
  const platformCounts = { youtube: p.videos.filter((v) => v.video.platform === 'youtube').length, tiktok: p.videos.filter((v) => v.video.platform === 'tiktok').length };
  const mixedPlatforms = platformCounts.youtube > 0 && platformCounts.tiktok > 0;
  // Kind chips count only the platform being shown.
  const inPlatform = p.videos.filter((v) => platform === 'all' || v.video.platform === platform);
  const kinds = kindsAll.map((k) => ({ ...k, count: platform === 'all' ? k.count : inPlatform.filter((v) => v.match?.kind === k.kind).length })).filter((k) => k.count > 0);
  const [openId, setOpenId] = useState<string | null>(null);
  const kindsAll = p.kinds.filter((k) => k.count > 0 && k.kind !== 'other');

  const list = useMemo(() => {
    const l = p.videos.filter((v) => (kind === 'all' || v.match?.kind === kind) && (platform === 'all' || v.video.platform === platform));
    return [...l].sort((a, b) => (sort === 'speed' ? b.viewsPerDay - a.viewsPerDay : (b.video.latestViews ?? 0) - (a.video.latestViews ?? 0)));
  }, [p.videos, kind, sort, platform]);
  // "This exact game" only helps when some videos are about similar games.
  const mixed = p.videos.some((v) => v.match?.product) && p.videos.some((v) => !v.match?.product);
  const open = openId ? p.videos.find((v) => v.video.id === openId) ?? null : null;
  // Mostly Shorts: show them tall, the way they are watched.
  const portrait = p.videos.filter((v) => v.video.isShort).length >= p.videos.length / 2;

  return (
    <div>
      {mixedPlatforms && (
        <div className="mb-4 flex gap-1 border-b border-border" role="group" aria-label="Platform">
          {([['all', 'All', p.videos.length], ['youtube', 'YouTube', platformCounts.youtube], ['tiktok', 'TikTok', platformCounts.tiktok]] as const).map(([id, label, n]) => (
            <button key={id} type="button" aria-pressed={platform === id} onClick={() => setPlatform(id)}
              className={cn('relative -mb-px flex h-10 items-center gap-1.5 px-3 text-[14px] font-medium', platform === id ? 'text-text' : 'text-muted hover:text-text')}>
              {label} <span className="font-mono text-[12px] text-faint">{n}</span>
              {platform === id && <span aria-hidden className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-accent" />}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kind of video">
          {kinds.length > 0 && (
            <>
              <Pill on={kind === 'all'} onClick={() => setKind('all')}>All <span className="font-mono text-faint">{inPlatform.length}</span></Pill>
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

      <ul className={cn('mt-5 grid gap-x-4 gap-y-7', portrait ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3')}>
        {list.map((v) => <VideoCard key={v.video.id} item={v} portrait={portrait} showProduct={mixed} showPlatform={mixedPlatforms} onOpen={() => setOpenId(v.video.id)} />)}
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

function VideoCard({ item, portrait, showProduct, showPlatform, onOpen }: { item: PlaybookVideo; portrait: boolean; showProduct: boolean; showPlatform: boolean; onOpen: () => void }) {
  const v = item.video;
  const len = duration(v.durationSec);
  return (
    <li>
      <button type="button" onClick={onOpen} className="group block w-full text-left">
        <span className={cn('relative block overflow-hidden rounded-[12px] bg-surface-2', portrait ? 'aspect-[9/16]' : 'aspect-video')}>
          {v.thumbnailUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={v.thumbnailUrl} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
          )}
          {showPlatform && <span className="absolute left-2 top-2 rounded-[5px] bg-black/75 px-1.5 py-0.5 text-[11px] font-medium text-white">{v.platform === 'tiktok' ? 'TikTok' : v.platform === 'youtube' ? 'YouTube' : v.platform}</span>}
          {len && <span className="absolute bottom-2 right-2 rounded-[5px] bg-black/75 px-1.5 py-0.5 font-mono text-[11px] text-white">{len}</span>}
          {showProduct && item.match?.product && <span className="absolute right-2 top-2 rounded-[5px] bg-white px-1.5 py-0.5 text-[11px] font-semibold text-black">This exact game</span>}
          {item.analysis && <span className="absolute bottom-2 left-2 rounded-[5px] bg-black/75 px-1.5 py-0.5 text-[11px] text-white">Breakdown</span>}
        </span>
        <span className="mt-3 flex items-baseline gap-2">
          <span className="font-mono text-[22px] font-semibold tabular-nums tracking-[-0.02em]">{short(v.latestViews)}</span>
          <span className="text-[13px] text-muted">views</span>
          {!portrait && <span className="ml-auto font-mono text-[13px] tabular-nums text-muted">{short(item.viewsPerDay)}/day</span>}
        </span>
        {portrait && <span className="block font-mono text-[12px] tabular-nums text-muted">{short(item.viewsPerDay)}/day</span>}
        <span className="mt-1 line-clamp-2 text-[14px] leading-[20px] group-hover:underline">{v.title ?? 'Untitled video'}</span>
        <span className="mt-1.5 flex min-w-0 items-center gap-2 whitespace-nowrap text-[12px] text-muted">
          {item.match && item.match.kind !== 'other' && <span className="shrink-0 rounded-full border border-border px-2 py-0.5">{KIND_LABEL[item.match.kind]}</span>}
          {item.match?.watched && <span className="inline-flex shrink-0 items-center gap-1 text-success" title="Our AI watched it and confirmed it matches this campaign"><Check size={12} aria-hidden />Verified</span>}
          {!portrait && v.creator?.displayName && <span className="truncate">{v.creator.displayName}</span>}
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

export function TemplatesTab({ p, onOpenVideos, onUse }: { p: CampaignPlaybook; onOpenVideos: () => void; onUse?: () => void }) {
  const [showOnce, setShowOnce] = useState(false);
  if (p.templates.length === 0) return <NeedsAnalysis p={p} what="templates" onOpenVideos={onOpenVideos} />;
  // Proven = used by 2+ videos. One-off edits are a weak signal, so they sit apart.
  const proven = p.templates.filter((t) => t.confidence !== 'low');
  const main = proven.length ? proven : p.templates.slice(0, 1);
  const once = p.templates.filter((t) => !main.includes(t));
  const analysed = p.stats.analysed;
  return (
    <div className="flex flex-col gap-6">
      <p className="text-[14px] text-muted">
        <span className="font-medium text-text">{main.length === 1 ? 'One edit style wins here.' : `${main.length} edit styles are proven here.`}</span>{' '}
        From {analysed} analysed {analysed === 1 ? 'video' : 'videos'}. Pick one, copy the recipe, and film it.
      </p>
      <ol className="flex flex-col gap-4">
        {main.map((t, i) => <TemplateCard key={t.id} t={t} rank={i + 1} best={i === 0} onUse={onUse} />)}
      </ol>
      {once.length > 0 && (
        <section className="rounded-[14px] border border-dashed border-border">
          <button type="button" onClick={() => setShowOnce((o) => !o)} aria-expanded={showOnce}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-[14px]">
            <span><span className="font-medium">Seen once</span> <span className="text-muted">· {once.length} more {once.length === 1 ? 'style' : 'styles'}, one video each. Worth a try, not proven.</span></span>
            <ChevronDown size={16} aria-hidden className={cn('shrink-0 text-muted transition-transform', showOnce && 'rotate-180')} />
          </button>
          {showOnce && (
            <ul className="divide-y divide-border border-t border-border">
              {once.map((t) => {
                const ex = t.examples[0];
                return (
                  <li key={t.id} className="flex items-center gap-3 px-4 py-2.5 text-[14px]">
                    <span className="min-w-0 flex-1 truncate">{t.label}</span>
                    <span className="hidden truncate text-[12.5px] text-muted sm:block">{[t.style.layout, t.style.sound].filter(Boolean).map((x) => cap(x)).join(' · ')}</span>
                    <span className="shrink-0 font-mono tabular-nums">{short(t.avgViews)}</span>
                    {ex && <a href={ex.url} target="_blank" rel="noreferrer noopener" aria-label={`Watch ${ex.title}`} className="shrink-0 text-muted hover:text-text"><ExternalLink size={14} /></a>}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

/** A template as a recipe: who it worked for (real Shorts), the numbers, then exactly how to edit it. */
function TemplateCard({ t, rank, best, onUse }: { t: EditTemplateStats; rank: number; best: boolean; onUse?: () => void }) {
  const st = t.style;
  const spec: [string, string][] = [
    ['Layout', cap(st.layout) || '–'],
    ['Captions', cap(st.captions) || '–'],
    ['Sound', cap(st.sound) || '–'],
    ['Pace', typeof st.avgCutsPerMinute === 'number' ? (st.avgCutsPerMinute < 6 ? `Slow, ${Math.round(st.avgCutsPerMinute)} cuts/min` : st.avgCutsPerMinute < 20 ? `Steady, ${Math.round(st.avgCutsPerMinute)} cuts/min` : `Fast, ${Math.round(st.avgCutsPerMinute)} cuts/min`) : '–'],
  ];
  const extras = [st.zooms ? 'Zoom-ins on the key moment' : null, st.loops ? 'Ends where it starts, so it loops' : null].filter(Boolean) as string[];
  const recipe = [
    `${t.label}: edit recipe`,
    ...spec.map(([k, v]) => `${k}: ${v}`),
    ...extras,
    t.notes[0] ? `Why it works: ${t.notes[0]}` : '',
  ].filter(Boolean).join('\n');

  return (
    <li className={cn('overflow-hidden rounded-[16px] border', best ? 'border-accent/60' : 'border-border')}>
      <div className="grid gap-5 p-5 md:grid-cols-[auto_minmax(0,1fr)]">
        {/* the proof: real videos, tall like Shorts */}
        <div className="flex gap-2">
          {t.examples.slice(0, 3).map((ex) => (
            <a key={ex.videoId} href={ex.url} target="_blank" rel="noreferrer noopener" title={ex.title}
              className="group relative block aspect-[9/16] w-[88px] shrink-0 overflow-hidden rounded-[10px] bg-surface-2 sm:w-[96px]">
              {ytThumb(ex.videoId) && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={ytThumb(ex.videoId)!} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.04]" />
              )}
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-1.5 pb-1.5 pt-6 font-mono text-[12px] font-semibold text-white">{short(ex.views)}</span>
            </a>
          ))}
        </div>

        <div className="flex min-w-0 flex-col">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[13px] text-faint">#{rank}</span>
            <h3 className="text-[19px] font-semibold tracking-[-0.015em]">{t.label}</h3>
            {best && <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-white">Best performing</span>}
          </div>
          <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2">
            <div><dt className="text-[11px] uppercase tracking-[0.06em] text-faint">Avg views</dt><dd className="font-mono text-[26px] font-semibold leading-tight tabular-nums tracking-[-0.02em]">{short(t.avgViews)}</dd></div>
            <div><dt className="text-[11px] uppercase tracking-[0.06em] text-faint">Videos</dt><dd className="font-mono text-[26px] font-semibold leading-tight tabular-nums">{t.videos}</dd></div>
            <div><dt className="text-[11px] uppercase tracking-[0.06em] text-faint">Per day</dt><dd className="font-mono text-[26px] font-semibold leading-tight tabular-nums text-muted">{short(t.avgViewsPerDay)}</dd></div>
          </dl>
          {t.notes[0] && <p className="mt-3 max-w-[640px] text-[14px] leading-[21px]">{t.notes[0]}</p>}
        </div>
      </div>

      {/* the recipe */}
      <div className={cn('border-t px-5 py-4', best ? 'border-accent/30 bg-accent/5' : 'border-border bg-surface-2/40')}>
        <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-faint">How to edit it</p>
        <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-3 lg:grid-cols-4">
          {spec.map(([k, v]) => (
            <div key={k} className="min-w-0"><dt className="text-[12px] text-muted">{k}</dt><dd className="text-[14px] font-medium">{v}</dd></div>
          ))}
        </dl>
        {extras.length > 0 && <p className="mt-3 text-[13px] text-muted">{extras.join(' · ')}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <CopyButton text={recipe} label="Copy recipe" />
          {onUse && <Button size="sm" variant="secondary" onClick={onUse}>Use this for my video</Button>}
          {t.patterns.length > 0 && <span className="ml-auto hidden text-[12px] text-faint md:block">Seen as: {t.patterns.slice(0, 2).join(', ')}</span>}
        </div>
      </div>
    </li>
  );
}

function ytThumb(videoId: string): string | null {
  const id = videoId.match(/^youtube:([\w-]{6,})$/)?.[1];
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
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
      {p.speed && p.speed.of > 0 && <SpeedCard sp={p.speed} />}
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

/** Speed: how fast they talk and where the picture slows down or speeds up. */
function SpeedCard({ sp }: { sp: NonNullable<CampaignPlaybook['speed']> }) {
  const talking = sp.voice.filter((v) => v.kind !== 'none');
  const silent = sp.voice.find((v) => v.kind === 'none')?.count ?? 0;
  const facts: [string, string][] = [
    ['Normal picture speed', `${sp.normalSpeed} of ${sp.of}`],
    ['No talking', `${silent} of ${sp.of}`],
    ['Talking pace', typeof sp.avgWordsPerMinute === 'number' ? `${Math.round(sp.avgWordsPerMinute)} wpm` : '–'],
  ];
  return (
    <section className="rounded-[14px] border border-border p-5">
      <h3 className="text-[11px] font-medium uppercase tracking-[0.08em] text-faint">Speed</h3>
      <dl className="mt-3 grid grid-cols-3 gap-4">
        {facts.map(([k, v]) => (
          <div key={k} className="min-w-0"><dt className="truncate text-[12px] text-muted">{k}</dt><dd className="mt-0.5 font-mono text-[20px] font-semibold tabular-nums">{v}</dd></div>
        ))}
      </dl>
      {talking.length > 0 && (
        <p className="mt-3 text-[13px] text-muted">When they talk: {talking.map((v) => `${v.kind} ×${v.count}`).join(', ')}.</p>
      )}
      {sp.effects.length > 0 && (
        <ul className="mt-3 flex flex-col divide-y divide-border border-t border-border">
          {sp.effects.map((e) => (
            <li key={e.kind} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2.5 text-[14px]">
              <span className="font-medium">{cap(e.kind)}</span>
              <span className="text-muted">{e.videos} {e.videos === 1 ? 'video' : 'videos'} · avg <span className="font-mono">{short(e.avgViews)}</span> views</span>
              {e.examples[0] && (() => {
                const x = e.examples[0];
                const href = ytAt(ytIdOf(x.videoId), x.at);
                return <span className="w-full text-[13px] text-muted">{href ? <a href={href} target="_blank" rel="noreferrer noopener" className="font-mono text-accent hover:underline">{x.at}</a> : x.at} {x.note}</span>;
              })()}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return <section><h3 className="text-[11px] font-medium uppercase tracking-[0.08em] text-faint">{title}</h3><div className="mt-2">{children}</div></section>;
}
