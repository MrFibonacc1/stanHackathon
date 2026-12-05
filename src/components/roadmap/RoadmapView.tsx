'use client';

import { Check, Copy, PenLine, RefreshCw, Sparkles } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { ApiError, api, type AgentPerson, type PersonLite, type Roadmap, type RoadmapRequest } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { AppShell } from '@/components/shell';
import { Badge, Button, ButtonLink, EmptyState, Spinner, cn } from '@/components/ui';
import { AlertIcon } from '@/components/ui/icons';
import { PageHeader, Skeleton, cardClass, fieldClass, pageClass } from '@/components/campaigns/bits';
import { useViewer } from '@/components/campaigns/useViewer';
import { DraftDialog } from '@/components/agent/parts';
import { mockEnabled, mockRoadmap } from './mock';
import { ContentIdeas, DistanceCard, Ladder, Stages, type VideoMap } from './RoadmapResult';
import { TargetPicker, type TargetChoice } from './TargetPicker';
import { roadmapToText } from './text';

type Weeks = 4 | 8 | 12;
const WEEKS: Weeks[] = [4, 8, 12];

const LOADING_STEPS = [
  'Finding your closest route…',
  'Picking the people one step nearer…',
  'Matching content to trending videos…',
  'Writing your week-by-week plan…',
];

type Run =
  | { state: 'idle' }
  | { state: 'loading'; req: RoadmapRequest }
  | { state: 'error'; req: RoadmapRequest; message: string; status?: number }
  | { state: 'ready'; req: RoadmapRequest; roadmap: Roadmap };

const errorText = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

/* ---------- loading ---------- */

function Progress({ step }: { step: number }) {
  return (
    <section className={cn(cardClass, 'p-6 sm:p-8')} aria-busy aria-live="polite">
      <p className="text-[17px] font-semibold tracking-[-0.01em]">Building your roadmap</p>
      <ol className="mt-5 grid gap-3.5">
        {LOADING_STEPS.map((label, i) => (
          <li key={label} className={cn('flex items-center gap-3 text-[14px] leading-5 transition-colors duration-300', i > step ? 'text-faint' : i === step ? 'text-text' : 'text-muted')}>
            <span className="grid size-5 shrink-0 place-items-center">
              {i < step ? (
                <span className="grid size-[18px] place-items-center rounded-full bg-surface-3 text-text"><Check size={11} strokeWidth={3} aria-hidden /></span>
              ) : i === step ? (
                <Spinner size={15} label="Working" />
              ) : (
                <span className="size-2 rounded-full bg-border-strong" aria-hidden />
              )}
            </span>
            {label}
          </li>
        ))}
      </ol>
      <div className="mt-8 grid gap-4 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]" aria-hidden>
        <Skeleton className="h-[220px]" />
        <Skeleton className="h-[220px]" />
      </div>
    </section>
  );
}

/* ---------- segmented control ---------- */

function WeeksControl({ value, onChange, labelId }: { value: Weeks; onChange: (w: Weeks) => void; labelId: string }) {
  return (
    <div role="radiogroup" aria-labelledby={labelId} className="inline-flex h-11 rounded-[12px] bg-surface-2 p-1">
      {WEEKS.map((w) => (
        <button
          key={w}
          type="button"
          role="radio"
          aria-checked={value === w}
          onClick={() => onChange(w)}
          className={cn(
            'min-w-[84px] rounded-[9px] px-3 text-[14px] font-medium transition-[background-color,color,box-shadow] duration-150',
            value === w ? 'bg-surface text-text shadow-sm dark:bg-surface-3' : 'text-muted hover:text-text',
          )}
        >
          {w} weeks
        </button>
      ))}
    </div>
  );
}

/* ---------- page ---------- */

export function RoadmapView() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const viewer = useViewer();
  const { viewerId, status } = viewer;
  const useMock = mockEnabled(new URLSearchParams(sp.toString()));

  const [target, setTarget] = useState<TargetChoice | null>(null);
  const [goal, setGoal] = useState('');
  const [weeks, setWeeks] = useState<Weeks>(8);
  const [run, setRun] = useState<Run>({ state: 'idle' });
  const [step, setStep] = useState(0);
  const [videos, setVideos] = useState<VideoMap>({});
  const [drafting, setDrafting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [prefillError, setPrefillError] = useState<string | null>(null);
  const reqSeq = useRef(0);
  const prefilled = useRef(false);
  const goalId = useId();
  const weeksLabelId = useId();

  const build = useCallback((req: RoadmapRequest, targetPerson?: PersonLite) => {
    const seq = ++reqSeq.current;
    setRun({ state: 'loading', req });
    setStep(0);
    (useMock ? mockRoadmap(req, targetPerson) : api.roadmap(req))
      .then((roadmap) => { if (seq === reqSeq.current) setRun({ state: 'ready', req, roadmap }); })
      .catch((err: unknown) => {
        if (seq === reqSeq.current) setRun({ state: 'error', req, message: errorText(err, 'Could not build the roadmap.'), status: err instanceof ApiError ? err.status : undefined });
      });
  }, [useMock]);

  // ?target=<personId> (from the explorer or Ask Stan): look the person up, then build straight away.
  useEffect(() => {
    if (prefilled.current || status !== 'ready' || !viewerId) return;
    const id = sp.get('target')?.trim().toLowerCase();
    if (!id || id === viewerId) { prefilled.current = true; return; }
    // Marked done only once the lookup lands, so a dev double-run of this effect still prefills.
    let alive = true;
    api.person(viewerId, id)
      .then((d) => {
        if (!alive) return;
        prefilled.current = true;
        const person = { id: d.person.id, name: d.person.name, position: d.person.position, company: d.person.company, isUploader: d.person.isUploader };
        setTarget({ kind: 'person', person, hop: d.path.found ? d.path.hops : null, shared: d.path.found && d.path.hops === 1 && d.path.steps[0]?.via === 'attr' });
        build({ viewer: viewerId, target: person.id, horizonWeeks: 8 }, person);
      })
      .catch((err: unknown) => {
        if (!alive) return;
        prefilled.current = true;
        setPrefillError(err instanceof ApiError && err.status === 404 ? 'That person is not in your web. Search for them, or describe them in your own words.' : errorText(err, 'Could not load that person.'));
      });
    return () => { alive = false; };
  }, [status, viewerId, sp, build]);

  // Calm progress: advance one line every 1.3s while waiting, holding on the last.
  const loading = run.state === 'loading';
  useEffect(() => {
    if (!loading) return;
    const t = setInterval(() => setStep((s) => Math.min(s + 1, LOADING_STEPS.length - 1)), 1300);
    return () => clearInterval(t);
  }, [loading]);

  // Load the Trending videos the roadmap links to (once each).
  const roadmap = run.state === 'ready' ? run.roadmap : null;
  const videoIds = useMemo(() => {
    if (!roadmap) return [];
    const ids = new Set<string>();
    roadmap.stages.forEach((s) => s.steps.forEach((st) => st.videoIds?.forEach((id) => ids.add(id))));
    roadmap.contentIdeas.forEach((c) => c.videoIds?.forEach((id) => ids.add(id)));
    return [...ids];
  }, [roadmap]);
  useEffect(() => {
    let alive = true;
    for (const id of videoIds) {
      if (id in videos) continue;
      api.viralVideo(id)
        .then((d) => { if (alive) setVideos((m) => ({ ...m, [id]: d.video })); })
        .catch(() => { if (alive) setVideos((m) => ({ ...m, [id]: 'missing' })); });
    }
    return () => { alive = false; };
    // `videos` is read only to skip ids already loaded; refetching on every load would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoIds]);

  const canBuild = !!viewerId && !!target && (target.kind === 'person' || target.text.trim().length >= 2) && !loading;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!canBuild || !viewerId || !target) return;
    const req: RoadmapRequest = {
      viewer: viewerId,
      ...(target.kind === 'person' ? { target: target.person.id } : { targetText: target.text.trim().slice(0, 200) }),
      goal: goal.trim() ? goal.trim().slice(0, 200) : undefined,
      horizonWeeks: weeks,
    };
    // Keep an in-web target in the URL so the plan can be reopened or shared.
    const next = new URLSearchParams(sp.toString());
    if (req.target) next.set('target', req.target); else next.delete('target');
    next.set('viewer', viewerId);
    prefilled.current = true;
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    build(req, target.kind === 'person' ? target.person : undefined);
  };

  const copy = async () => {
    if (!roadmap) return;
    const title = (id: string) => { const v = videos[id]; return v && v !== 'missing' ? v.title : undefined; };
    try { await navigator.clipboard.writeText(roadmapToText(roadmap, title)); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard blocked */ }
  };

  // A result belongs to the viewer it was built for; switching "view as" hides it.
  const current = run.state !== 'idle' && run.req.viewer === viewerId ? run : null;
  const firstRung = roadmap?.ladder[0];
  // A direct friend on the first rung is the one to ask for the intro to the target; otherwise message the rung itself.
  const askFriend = !!(firstRung && roadmap?.target.person && firstRung.hop !== null && firstRung.hop <= 1 && (roadmap.distance.hops ?? 0) >= 2);
  const draftItem: AgentPerson | null = !firstRung
    ? null
    : askFriend && roadmap?.target.person
      ? { person: roadmap.target.person, hop: roadmap.distance.hops, via: firstRung.person, why: firstRung.why }
      : { person: firstRung.person, hop: firstRung.hop, why: firstRung.why };
  // A bare 404 with no error body means the /api/roadmap route itself is missing (not an unknown person).
  const routeMissing = current?.state === 'error' && current.status === 404 && /^Request failed/.test(current.message);
  const devHint = process.env.NODE_ENV !== 'production' && routeMissing;

  return (
    <AppShell active="roadmap" title="Roadmap">
      <div className={pageClass}>
        <PageHeader
          title="Plan a way in"
          sub="Pick someone out of reach. Stan Campaigns finds the real people between you, and a week-by-week plan of who to meet and what to post so the ask lands warm."
        />

        {status === 'error' ? (
          <div role="alert" className="mt-8">
            <EmptyState icon={<AlertIcon size={20} />} title="Your web did not load" actions={<Button variant="secondary" size="sm" onClick={viewer.retry}>Try again</Button>}>
              {viewer.error}
            </EmptyState>
          </div>
        ) : status === 'empty' ? (
          <div className="mt-8">
            <EmptyState title="No web yet" actions={<ButtonLink href="/upload" size="sm">Build your web</ButtonLink>}>
              A roadmap walks through real people you know. Add your LinkedIn or Instagram first.
            </EmptyState>
          </div>
        ) : (
          <>
            <form onSubmit={submit} className={cn(cardClass, 'mt-8 p-5 sm:mt-10 sm:p-6')} aria-label="Roadmap setup">
              <p className="text-[13px] font-medium leading-[18px]">Who do you want to meet?</p>
              <div className="mt-1.5">
                {status === 'loading' ? (
                  <Skeleton className="h-[52px]" />
                ) : (
                  <TargetPicker viewerId={viewerId} value={target} onChange={(v) => { setTarget(v); setPrefillError(null); }} />
                )}
              </div>
              {prefillError && <p role="alert" className="mt-2 text-[13px] leading-[18px] text-danger">{prefillError}</p>}

              <div className="mt-5 grid gap-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
                <div className="min-w-0">
                  <label htmlFor={goalId} className="text-[13px] font-medium leading-[18px]">
                    Goal <span className="font-normal text-faint">(optional)</span>
                  </label>
                  <input
                    id={goalId}
                    value={goal}
                    maxLength={200}
                    onChange={(e) => setGoal(e.target.value)}
                    placeholder="Get on their podcast"
                    className={cn(fieldClass, 'mt-1.5 h-11 py-0')}
                  />
                </div>
                <div>
                  <p id={weeksLabelId} className="text-[13px] font-medium leading-[18px]">Timeframe</p>
                  <div className="mt-1.5"><WeeksControl value={weeks} onChange={setWeeks} labelId={weeksLabelId} /></div>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Button type="submit" size="lg" disabled={!canBuild}>
                  {loading ? <><Spinner size={15} label="Building" /> Building…</> : 'Build my roadmap'}
                </Button>
                <span className="text-[13px] leading-[18px] text-faint">Stan Campaigns never contacts anyone. You do every step yourself.</span>
                {useMock && <Badge tone="warning">Mock data</Badge>}
              </div>
            </form>

            <div className="mt-6 pb-10">
              {!current && (
                <div className="rounded-lg border border-dashed border-border-strong px-5 py-10 text-center">
                  <p className="text-[15px] font-semibold">Your roadmap shows up here</p>
                  <p className="mx-auto mt-1 max-w-[420px] text-[14px] leading-[21px] text-muted">
                    Try someone in your web, or describe someone you have never met, like &ldquo;Ali Abdaal, productivity YouTuber&rdquo;.
                  </p>
                </div>
              )}

              {current?.state === 'loading' && <Progress step={step} />}

              {current?.state === 'error' && (
                <div role="alert" className={cardClass}>
                  <EmptyState
                    icon={<AlertIcon size={20} />}
                    title={routeMissing ? 'Roadmaps are not ready yet' : 'The roadmap did not build'}
                    actions={<Button variant="secondary" size="sm" onClick={() => build(current.req, target?.kind === 'person' && target.person.id === current.req.target ? target.person : undefined)}>Try again</Button>}
                  >
                    {routeMissing ? 'The roadmap service is not switched on yet. Try again in a little while.' : current.message}
                    {devHint && <span className="mt-2 block text-faint">Dev: add <code className="font-mono">?mock=1</code> to the URL to see a sample roadmap.</span>}
                  </EmptyState>
                </div>
              )}

              {current?.state === 'ready' && roadmap && (
                <div className="grid gap-4">
                  <section className={cn(cardClass, 'p-5 sm:p-6')} aria-label="Roadmap summary">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={roadmap.source === 'ai' ? 'accent' : 'neutral'}>
                        {roadmap.source === 'ai' ? <><Sparkles size={12} aria-hidden /> AI plan</> : 'Template plan'}
                      </Badge>
                      <Badge tone="outline" mono>{current.req.horizonWeeks ?? 8} weeks</Badge>
                    </div>
                    <h2 className="mt-3 break-words text-[24px] font-bold leading-[30px] tracking-[-0.03em] sm:text-[28px] sm:leading-[34px]">
                      Your way to {roadmap.target.label}
                    </h2>
                    {roadmap.summary && <p className="mt-2 max-w-[720px] text-[15px] leading-[23px] text-muted">{roadmap.summary}</p>}
                    {roadmap.source === 'template' && (
                      <p className="mt-2 text-[13px] leading-[18px] text-faint">Built from a template. Plans read better with an AI key set on the server.</p>
                    )}
                    <div className="mt-5 flex flex-wrap gap-2">
                      {firstRung && viewerId && (
                        <Button size="sm" onClick={() => setDrafting(true)}>
                          <PenLine size={14} aria-hidden /> {askFriend ? 'Ask' : 'Message'} {firstRung.person.name.split(/\s+/)[0]}{askFriend ? ' for an intro' : ''}
                        </Button>
                      )}
                      <Button variant="secondary" size="sm" onClick={copy} aria-live="polite">
                        {copied ? <><Check size={14} aria-hidden /> Copied</> : <><Copy size={14} aria-hidden /> Copy as text</>}
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => build(current.req, target?.kind === 'person' && target.person.id === current.req.target ? target.person : undefined)}>
                        <RefreshCw size={14} aria-hidden /> Regenerate
                      </Button>
                    </div>
                  </section>

                  <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
                    <div className="grid gap-4 md:grid-cols-2 xl:sticky xl:top-4 xl:grid-cols-1">
                      <DistanceCard roadmap={roadmap} />
                      <Ladder roadmap={roadmap} viewerId={viewerId} />
                    </div>
                    <div className="grid min-w-0 gap-4">
                      <Stages roadmap={roadmap} viewerId={viewerId} videos={videos} />
                      <ContentIdeas roadmap={roadmap} videos={videos} />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {drafting && draftItem && viewerId && (
        <DraftDialog
          item={draftItem}
          viewerId={viewerId as PersonId}
          onClose={() => setDrafting(false)}
        />
      )}
    </AppShell>
  );
}

export function RoadmapFallback() {
  return (
    <AppShell active="roadmap" title="Roadmap">
      <div className={pageClass}>
        <PageHeader title="Plan a way in" sub="Pick someone out of reach. Stan Campaigns finds the real people between you, and a week-by-week plan of who to meet and what to post so the ask lands warm." />
        <Skeleton className="mt-8 h-[260px] sm:mt-10" />
      </div>
    </AppShell>
  );
}
