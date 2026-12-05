'use client';

import { ArrowRight, BookOpen, Megaphone, RefreshCw, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ApiError, api, type AdvertiserSession, type FeatureEffort, type ViralFeature, type ViralVideo } from '@/lib/api-client';
import { VideoCard } from '@/components/viral/VideoCard';
import { Badge, Button, Card, EmptyState } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { CalmSteps, InlineError } from './bits';
import { classify, errorText, tok, type Failure } from './session';

const EFFORT: Record<FeatureEffort, { label: string; tone: 'success' | 'warning' | 'neutral' }> = {
  small: { label: 'Small build', tone: 'success' },
  medium: { label: 'Medium build', tone: 'neutral' },
  large: { label: 'Large build', tone: 'warning' },
};

// Trending videos are shared by several features; fetch each once per page load.
const videoCache = new Map<string, Promise<ViralVideo | null>>();
function loadVideo(id: string): Promise<ViralVideo | null> {
  let p = videoCache.get(id);
  if (!p) {
    p = api.viralVideo(id).then((d) => d.video).catch(() => null);
    videoCache.set(id, p);
  }
  return p;
}

type Load =
  | { state: 'loading' }
  | { state: 'ready'; features: ViralFeature[] }
  | { state: 'needs-profile' }
  | { state: 'error'; message: string };

/** Step 4: product features that would make the brand spread, grounded in trending videos. Only after the learner. */
export function FeaturesStep({ session, onFeatures, onLearn, onNext, onFailure }: {
  session: AdvertiserSession;
  onFeatures: (f: ViralFeature[]) => void;
  onLearn: () => void;
  onNext: () => void;
  onFailure: (f: Failure) => void;
}) {
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [regen, setRegen] = useState(false);
  const [regenError, setRegenError] = useState<string | null>(null);
  const [regenSame, setRegenSame] = useState(false);

  useEffect(() => {
    let alive = true;
    api.viralFeatures(session.advertiserId, tok(session))
      .then((features) => {
        if (!alive) return;
        setLoad({ state: 'ready', features });
        onFeatures(features);
      })
      .catch(async (err: unknown) => {
        if (!alive) return;
        if (err instanceof ApiError && err.status === 409) return setLoad({ state: 'needs-profile' });
        const f = await classify(err, 'Could not load viral features.');
        if (!alive) return;
        if (f.kind === 'error') setLoad({ state: 'error', message: f.message });
        else onFailure(f);
      });
    return () => { alive = false; };
    // onFeatures/onFailure are stable setters from the parent; reload only on session or retry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.advertiserId, session.token, attempt]);

  const regenerate = async () => {
    setRegen(true);
    setRegenError(null);
    setRegenSame(false);
    const before = load.state === 'ready' ? load.features.map((f) => f.title).join('|') : '';
    try {
      const features = await api.viralFeatures(session.advertiserId, tok(session), true);
      // Without an AI key the ideas come from fixed templates, so asking again can return the same list.
      setRegenSame(features.map((f) => f.title).join('|') === before);
      setLoad({ state: 'ready', features });
      onFeatures(features);
    } catch (err) {
      setRegenError(errorText(err, 'Could not make new ideas.'));
    } finally {
      setRegen(false);
    }
  };

  if (load.state === 'loading') {
    return (
      <div className="mx-auto mt-8 max-w-[520px]">
        <CalmSteps
          title="Finding viral features"
          steps={['Reading your business profile', 'Checking top videos in your niche', 'Matching formats to your product', 'Writing feature ideas']}
        />
      </div>
    );
  }
  if (load.state === 'needs-profile') {
    return (
      <Card className="mt-8">
        <EmptyState icon={<BookOpen />} title="Learn about your business first" actions={<Button onClick={onLearn}>Describe your business</Button>}>
          Viral features come from what your business does and what is spreading in its niche, so we need the business profile first.
        </EmptyState>
      </Card>
    );
  }
  if (load.state === 'error') {
    return (
      <Card className="mt-8">
        <EmptyState title="Could not load viral features" actions={<Button variant="secondary" onClick={() => { setLoad({ state: 'loading' }); setAttempt((n) => n + 1); }}>Try again</Button>}>
          {load.message}
        </EmptyState>
      </Card>
    );
  }

  const { features } = load;
  return (
    <div className="mt-8 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[560px] text-[15px] leading-[23px] text-muted">
          Ideas to build into the product so people share it on their own. Each one comes with the content angle it gives creators.
        </p>
        <Button variant="secondary" size="sm" onClick={regenerate} disabled={regen}>
          <RefreshCw size={14} strokeWidth={1.75} aria-hidden className={cn(regen && 'animate-spin')} />
          {regen ? 'Thinking…' : 'New ideas'}
        </Button>
      </div>
      {regenError && <InlineError>{regenError}</InlineError>}
      {regenSame && !regenError && (
        <p role="status" className="text-[14px] leading-[21px] text-muted">
          These are still the best matches for your profile. Edit the business profile to get different ideas.
        </p>
      )}

      {features.length === 0 ? (
        <Card>
          <EmptyState icon={<Sparkles />} title="No ideas yet">Try “New ideas”, or add more detail to your business profile.</EmptyState>
        </Card>
      ) : (
        <ol className="flex flex-col gap-4">
          {features.map((f, i) => <FeatureCard key={f.id} feature={f} index={i} />)}
        </ol>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3">
        <Button size="lg" onClick={onNext}>
          Create a campaign
          <ArrowRight size={17} strokeWidth={1.75} aria-hidden />
        </Button>
      </div>
    </div>
  );
}

export function FeatureCard({ feature, index, compactCard = false }: { feature: ViralFeature; index?: number; compactCard?: boolean }) {
  const effort = EFFORT[feature.effort] ?? EFFORT.medium;
  return (
    <li className="list-none rounded-lg border border-border bg-surface shadow-sm">
      <div className={cn('flex flex-col gap-4', compactCard ? 'p-4' : 'p-5 sm:p-6')}>
        <div className={cn('flex flex-wrap items-start gap-3', compactCard && 'flex-col-reverse gap-2')}>
          {index !== undefined && (
            <span className="num grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-[13px] text-muted">{index + 1}</span>
          )}
          <div className="min-w-0 flex-1">
            <h3 className="text-[17px] font-semibold leading-6 tracking-[-0.015em]">{feature.title}</h3>
            <p className="mt-1 text-[14px] leading-[21px] text-text/90">{feature.what}</p>
          </div>
          <Badge tone={effort.tone}>{effort.label}</Badge>
        </div>
        {!compactCard && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-md bg-surface-2 p-3.5">
              <p className="flex items-center gap-1.5 text-[12px] font-medium uppercase tracking-[0.06em] text-muted">
                <Sparkles size={13} strokeWidth={1.75} aria-hidden />Why it spreads
              </p>
              <p className="mt-1.5 text-[14px] leading-[21px]">{feature.whyItSpreads}</p>
            </div>
            <div className="rounded-md bg-surface-2 p-3.5">
              <p className="flex items-center gap-1.5 text-[12px] font-medium uppercase tracking-[0.06em] text-muted">
                <Megaphone size={13} strokeWidth={1.75} aria-hidden />Campaign hook
              </p>
              <p className="mt-1.5 text-[14px] leading-[21px]">{feature.campaignHook}</p>
            </div>
          </div>
        )}
        {!compactCard && feature.exampleVideoIds.length > 0 && <ExampleVideos ids={feature.exampleVideoIds} />}
      </div>
    </li>
  );
}

function ExampleVideos({ ids }: { ids: string[] }) {
  const key = ids.slice(0, 3).join('|');
  const [videos, setVideos] = useState<{ key: string; list: ViralVideo[] } | null>(null);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    Promise.all(key.split('|').map(loadVideo)).then((list) => {
      if (alive) setVideos({ key, list: list.filter((v): v is ViralVideo => !!v) });
    });
    return () => { alive = false; };
  }, [key]);

  const ready = videos?.key === key;
  if (ready && videos.list.length === 0) return null;
  return (
    <div>
      <p className="mb-2.5 text-[13px] font-medium text-muted">Trending videos behind this idea</p>
      {ready ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {videos.list.map((v) => <VideoCard key={v.id} video={v} now={now} compactCard />)}
        </ul>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {key.split('|').map((id) => <div key={id} aria-hidden className="h-[220px] animate-pulse rounded-lg bg-surface-2" />)}
        </div>
      )}
    </div>
  );
}
