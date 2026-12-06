'use client';

import { ArrowUpRight, Flag, Lightbulb, Route } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { PersonLite, Roadmap, RoadmapStepKind, ViralVideo } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { Avatar, Badge, cn } from '@/components/ui';
import { Skeleton, cardClass } from '@/components/campaigns/bits';
import { PlatformBadge, Thumb, creatorName } from '@/components/viral/bits';
import { videoHref } from '@/components/viral/VideoCard';
import { distanceHeadline } from './text';

/** Loaded Trending videos by id: a video, 'missing' (404 or error) or absent while loading. */
export type VideoMap = Record<string, ViralVideo | 'missing'>;

const roleLine = (p: { position?: string; company?: string }) => [p.position, p.company].filter(Boolean).join(' · ');
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

export function exploreHref(viewerId: PersonId | null, focus: PersonId) {
  return `/explore?${viewerId ? `viewer=${encodeURIComponent(viewerId)}&` : ''}focus=${encodeURIComponent(focus)}`;
}

const KIND_LABEL: Record<RoadmapStepKind, string> = {
  warm_intro: 'Warm intro', get_closer: 'Get closer', content: 'Content', engage: 'Engage',
  collab: 'Collab', event: 'Event', reach_out: 'Reach out',
};

function CardTitle({ icon, children, aside }: { icon: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="flex min-w-0 items-center gap-2 text-[15px] font-semibold leading-5 tracking-[-0.01em] [&_svg]:shrink-0 [&_svg]:text-muted">
        {icon}
        <span className="min-w-0 truncate">{children}</span>
      </h2>
      {aside}
    </div>
  );
}

/* ---------- distance today ---------- */

export function DistanceCard({ roadmap }: { roadmap: Roadmap }) {
  const { distance, target } = roadmap;
  return (
    <section className={cn(cardClass, 'p-5')} aria-label="Distance today">
      <p className="label-caps">Distance today</p>
      <p className="mt-2 text-[26px] font-bold leading-[30px] tracking-[-0.03em]">{distanceHeadline(distance.hops, distance.explanation)}</p>
      <p className="mt-2 text-[14px] leading-[21px] text-muted">{distance.explanation}</p>
      {!target.inWeb && target.fields.length > 0 && (
        <p className="mt-3 text-[13px] leading-[18px] text-faint">We looked for the people closest to {target.label.split(',')[0]} in your web instead.</p>
      )}
    </section>
  );
}

/* ---------- ladder ---------- */

function Rung({ children, dot, last }: { children: ReactNode; dot: ReactNode; last?: boolean }) {
  return (
    <li className="relative flex gap-3.5 pb-4 last:pb-0">
      {!last && <span aria-hidden className="absolute left-[17px] top-9 bottom-0 w-px bg-border-strong" />}
      <span className="relative z-[1] shrink-0">{dot}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </li>
  );
}

export function Ladder({ roadmap, viewerId }: { roadmap: Roadmap; viewerId: PersonId | null }) {
  const { ladder, target } = roadmap;
  const targetPerson = target.person;
  return (
    <section className={cn(cardClass, 'p-5')} aria-label="Ladder to your target">
      <CardTitle icon={<Route size={17} strokeWidth={1.75} aria-hidden />}>Your ladder</CardTitle>
      <p className="mt-1 text-[13px] leading-[18px] text-muted">Real people, each one step nearer.</p>
      <ol className="mt-5">
        <Rung dot={<Avatar name="You" size={36} you />}>
          <div className="pt-2 text-[14px] font-semibold leading-5">You</div>
        </Rung>
        {ladder.length === 0 && (
          <Rung dot={<span className="grid size-9 place-items-center rounded-full border border-dashed border-border-strong" />}>
            <p className="pt-2 text-[13px] leading-[18px] text-muted">No one in your web is close to them yet. The content stages below build that bridge.</p>
          </Rung>
        )}
        {ladder.map((l, i) => (
          <Rung key={`${l.person.id}-${i}`} dot={<Avatar name={l.person.name} person={l.person} size={36} />}>
            <Link
              href={exploreHref(viewerId, l.person.id)}
              className="group -mx-2 -mt-1 block rounded-[10px] px-2 py-1 transition-colors duration-150 hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
            >
              <span className="flex items-center gap-2">
                <span className="min-w-0 truncate text-[14px] font-semibold leading-5">{l.person.name}</span>
                <Badge mono className="h-5 shrink-0 px-1.5 text-[11px]" tone={rungLink(l) === 'social' ? 'accent' : 'neutral'}>
                  {rungBadge(l)}
                </Badge>
                <ArrowUpRight size={14} aria-hidden className="ml-auto shrink-0 text-faint transition-colors group-hover:text-text" />
              </span>
              {roleLine(l.person) && <span className="block truncate text-[12px] leading-4 text-muted">{roleLine(l.person)}</span>}
              {sharedLine(l) && <span className="mt-1 block text-[12px] font-medium leading-4 text-muted">{sharedLine(l)}</span>}
              <span className="mt-1 block text-[13px] leading-[19px] text-text/85">{l.why}</span>
            </Link>
          </Rung>
        ))}
        <Rung
          last
          dot={
            <span className="grid size-9 place-items-center rounded-full bg-primary text-primary-ink">
              <Flag size={15} strokeWidth={2} aria-hidden />
            </span>
          }
        >
          {targetPerson ? (
            <Link href={exploreHref(viewerId, targetPerson.id)} className="group -mx-2 -mt-1 block rounded-[10px] px-2 py-1 transition-colors hover:bg-surface-2">
              <span className="block truncate text-[14px] font-semibold leading-5">{targetPerson.name}</span>
              <span className="block truncate text-[12px] leading-4 text-muted">{roleLine(targetPerson) || 'Your target'}</span>
            </Link>
          ) : (
            <div>
              <span className="block break-words text-[14px] font-semibold leading-5">{target.label}</span>
              <span className="block text-[12px] leading-4 text-muted">Your target · not in your web</span>
            </div>
          )}
        </Rung>
      </ol>
    </section>
  );
}

/* ---------- videos ---------- */

function VideoMini({ id, videos }: { id: string; videos: VideoMap }) {
  const v = videos[id];
  if (v === 'missing') return null;
  if (!v) {
    return (
      <li className="flex items-center gap-3 rounded-[12px] border border-border p-2">
        <Skeleton className="h-[42px] w-[68px] shrink-0" />
        <Skeleton className="h-4 flex-1" />
      </li>
    );
  }
  return (
    <li className="min-w-0">
      <Link
        href={videoHref(v.id)}
        className="group flex min-w-0 items-center gap-3 rounded-[12px] border border-border bg-surface p-2 transition-colors duration-150 hover:border-border-strong hover:bg-surface-2/60"
      >
        <Thumb video={v} className="h-[50px] w-[80px] shrink-0 rounded-[8px]" iconSize={14} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium leading-[18px]">{v.title || 'Untitled video'}</span>
          <span className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5 text-[12px] leading-4 text-muted">
            <PlatformBadge platform={v.platform} className="h-5 shrink-0 px-2 text-[11px]" />
            {v.sample && <Badge tone="warning" className="h-5 shrink-0 px-2 text-[11px]">Sample</Badge>}
            <span className="min-w-0 truncate">{creatorName(v)}</span>
          </span>
        </span>
      </Link>
    </li>
  );
}

function VideoList({ ids, videos }: { ids?: string[]; videos: VideoMap }) {
  const shown = (ids ?? []).filter((id) => videos[id] !== 'missing');
  if (shown.length === 0) return null;
  return <ul className="mt-3 grid gap-2">{shown.map((id) => <VideoMini key={id} id={id} videos={videos} />)}</ul>;
}

function PeopleChips({ people, viewerId }: { people?: PersonLite[]; viewerId: PersonId | null }) {
  if (!people?.length) return null;
  return (
    <ul className="mt-2.5 flex flex-wrap gap-1.5">
      {people.map((p) => (
        <li key={p.id} className="min-w-0 max-w-full">
          <Link
            href={exploreHref(viewerId, p.id)}
            className="flex min-w-0 items-center gap-1.5 rounded-pill bg-surface-2 py-0.5 pl-0.5 pr-2.5 text-[12px] font-medium leading-5 transition-colors hover:bg-surface-3"
          >
            <Avatar name={p.name} person={p} size={20} />
            <span className="min-w-0 truncate">{p.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/* ---------- stages ---------- */

export function Stages({ roadmap, viewerId, videos }: { roadmap: Roadmap; viewerId: PersonId | null; videos: VideoMap }) {
  if (roadmap.stages.length === 0) {
    return (
      <section className={cn(cardClass, 'p-5 text-[14px] text-muted')}>No steps came back for this plan. Try regenerating it.</section>
    );
  }
  return (
    <div className="grid gap-4">
      {roadmap.stages.map((s, si) => (
        <section key={`${s.title}-${si}`} className={cn(cardClass, 'p-5 sm:p-6')} aria-label={s.title}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="text-[18px] font-semibold leading-6 tracking-[-0.02em]">
              <span className="mr-2 font-mono text-[13px] font-medium text-faint">{String(si + 1).padStart(2, '0')}</span>
              {s.title}
            </h2>
            <span className="font-mono text-[12px] text-muted">{s.weeks}</span>
          </div>
          {s.goal && <p className="mt-1.5 text-[14px] leading-[21px] text-muted">{s.goal}</p>}
          <ol className="mt-5">
            {s.steps.map((st, i) => (
              <li key={st.id} className="relative flex gap-4 pb-5 last:pb-0">
                {i < s.steps.length - 1 && <span aria-hidden className="absolute bottom-0 left-[21px] top-8 w-px bg-border" />}
                <span className="relative z-[1] flex h-7 w-[43px] shrink-0 items-center justify-center rounded-pill border border-border bg-surface-2 font-mono text-[11px] font-medium text-text">
                  <span className="sr-only">Week </span>W{st.week}
                </span>
                <div className="min-w-0 flex-1 pt-0.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h3 className="text-[15px] font-semibold leading-[21px] tracking-[-0.01em]">{st.title}</h3>
                    <span className="text-[12px] leading-4 text-faint">{KIND_LABEL[st.kind] ?? st.kind}</span>
                  </div>
                  {st.detail && <p className="mt-1 text-[14px] leading-[21px] text-muted">{st.detail}</p>}
                  <PeopleChips people={st.people} viewerId={viewerId} />
                  <VideoList ids={st.videoIds} videos={videos} />
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

/* ---------- content ideas ---------- */

export function ContentIdeas({ roadmap, videos }: { roadmap: Roadmap; videos: VideoMap }) {
  if (roadmap.contentIdeas.length === 0) return null;
  return (
    <section className={cn(cardClass, 'p-5 sm:p-6')} aria-label="Content ideas">
      <CardTitle icon={<Lightbulb size={17} strokeWidth={1.75} aria-hidden />}>Content ideas</CardTitle>
      <p className="mt-1 text-[13px] leading-[18px] text-muted">In {firstName(roadmap.target.label.split(',')[0])}&rsquo;s niche, with trending videos to borrow from.</p>
      <ul className="mt-4 grid gap-3">
        {roadmap.contentIdeas.map((c, i) => (
          <li key={i} className="rounded-[14px] bg-surface-2/70 p-4">
            <p className="text-[15px] font-semibold leading-[21px] tracking-[-0.01em]">{c.title}</p>
            <p className="mt-1 text-[13px] leading-[19px] text-muted">{c.why}</p>
            <VideoList ids={c.videoIds} videos={videos} />
          </li>
        ))}
      </ul>
    </section>
  );
}

type LadderEntry = Roadmap['ladder'][number];
/** How a one-step rung is linked to the viewer: a real tie ('social') or only something in common ('shared'). */
function rungLink(l: LadderEntry): 'social' | 'shared' | null {
  if (l.hop !== 1) return null;
  if (l.linked) return l.linked;
  // A response without `linked`: only trust the text when it names a real tie.
  return /your direct contact|connected to you|you follow each other/i.test(l.why) ? 'social' : null;
}
function rungBadge(l: LadderEntry): string {
  if (l.hop === null) return 'not linked';
  if (l.hop !== 1) return `${l.hop} steps`;
  const link = rungLink(l);
  return link === 'social' ? 'Friend' : link === 'shared' ? 'not connected' : '1 step';
}
/** "Not connected yet · you share University of Toronto" for a rung only linked by something in common. */
function sharedLine(l: LadderEntry): string | null {
  if (rungLink(l) !== 'shared') return null;
  return l.shared ? `Not connected yet · you share ${l.shared}` : 'Not connected yet';
}
