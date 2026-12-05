'use client';

import { LayoutDashboard, LogOut } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { api, type AdvertiserSession, type BusinessProfile, type ViralFeature } from '@/lib/api-client';
import { Button, ButtonLink, Spinner } from '@/components/ui';
import { AccountStep } from './AccountStep';
import { BrandAppShell } from './BrandAppShell';
import { BrandShell, FailureState, PageTitle, STEPS, StepIndicator, type StepIndex } from './bits';
import { CampaignStep } from './CampaignStep';
import { FeaturesStep } from './FeaturesStep';
import { LearnStep } from './LearnStep';
import { ReviewStep } from './ReviewStep';
import { classify, tok, useAdvertiser, writeAdvertiser, type Failure } from './session';

const STEP_PARAM: Record<string, StepIndex> = { account: 0, business: 1, review: 2, features: 3, campaign: 4 };

const TITLES: Record<StepIndex, { title: string; sub: string }> = {
  0: { title: 'Bring your brand to creators', sub: 'Set up in a few minutes: tell us about the business, see product features that could go viral, then fund a campaign.' },
  1: { title: 'Your business', sub: 'We learn what you do and research your niche. Nothing is published.' },
  2: { title: 'Here is what we learned', sub: 'Check it and fix anything that looks off. Your edits are kept if you run the learner again.' },
  3: { title: 'Viral features', sub: 'Product features that tend to spread in your niche, based on what is trending now.' },
  4: { title: 'Create a campaign', sub: 'Set a fixed budget and how creators are paid. Creators see it on their Campaigns board.' },
};

type Boot =
  | { state: 'loading' }
  | { state: 'ready'; profile: BusinessProfile | null; website?: string }
  | { state: 'failed'; failure: Failure };

/** /brand: Account → Your business → Review → Viral features → Campaign. Returning brands resume. */
export function BrandOnboarding() {
  const session = useAdvertiser();
  // A new ?step= (e.g. from the dashboard) starts that step fresh, even if Next kept this page's state.
  const stepParam = useSearchParams().get('step') ?? '';
  if (session === undefined) {
    return <BrandShell><div className="grid min-h-[40vh] place-items-center"><Spinner size={20} /></div></BrandShell>;
  }
  if (!session) return <BrandShell><NewBrand /></BrandShell>;
  // A saved brand gets the sidebar shell; new brands keep the slim top bar while they sign up.
  const active = stepParam === 'campaign' ? 'new' : stepParam === 'features' ? 'features' : 'profile';
  return (
    <BrandAppShell active={active} title="Set up">
      <div className="mx-auto w-full max-w-[880px]">
        <Resumed key={`${session.advertiserId}|${stepParam}`} session={session} asked={STEP_PARAM[stepParam]} />
      </div>
    </BrandAppShell>
  );
}

function NewBrand() {
  const [failure, setFailure] = useState<Failure | null>(null);
  return (
    <>
      <PageTitle title={TITLES[0].title} sub={TITLES[0].sub} />
      <StepIndicator current={0} reached={0} onPick={() => {}} />
      {failure ? <FailureState failure={failure} onRetry={() => setFailure(null)} /> : <AccountStep onFailure={setFailure} />}
    </>
  );
}

function Resumed({ session, asked }: { session: AdvertiserSession; asked: StepIndex | undefined }) {
  const [boot, setBoot] = useState<Boot>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [step, setStep] = useState<StepIndex | null>(null);
  const [features, setFeatures] = useState<ViralFeature[]>([]);
  const [failure, setFailure] = useState<Failure | null>(null);

  useEffect(() => {
    let alive = true;
    api.advertiserDashboard(session.advertiserId, tok(session))
      .then((d) => {
        if (!alive) return;
        if (d.advertiser?.name && d.advertiser.name !== session.name) writeAdvertiser({ ...session, name: d.advertiser.name });
        setBoot({ state: 'ready', profile: d.profile ?? null, website: d.advertiser?.website });
      })
      .catch(async (err: unknown) => {
        const f = await classify(err, 'Could not load your brand.');
        if (alive) setBoot({ state: 'failed', failure: f });
      });
    return () => { alive = false; };
  }, [session, attempt]);

  const reset = useCallback(() => writeAdvertiser(null), []);
  const retry = () => { setBoot({ state: 'loading' }); setFailure(null); setAttempt((n) => n + 1); };

  if (boot.state === 'loading') {
    return (
      <div className="grid min-h-[40vh] place-items-center text-muted">
        <span className="flex items-center gap-2 text-[14px]"><Spinner size={16} />Opening {session.name}…</span>
      </div>
    );
  }
  if (boot.state === 'failed') return <FailureState failure={boot.failure} onRetry={retry} onReset={reset} />;

  const profile = boot.profile;
  // Without a profile only the learner is open; with one, everything is.
  const reached = profile ? 4 : 1;
  const fallback: StepIndex = profile ? 2 : 1;
  const current: StepIndex = step ?? (asked !== undefined && asked <= reached && asked > 0 ? asked : fallback);
  const website = boot.website;
  const setProfile = (p: BusinessProfile) => setBoot({ state: 'ready', profile: p, website });
  const go = (i: StepIndex) => {
    setStep(i);
    // Inside the sidebar shell the main panel scrolls, not the window.
    document.getElementById('main')?.scrollTo({ top: 0, behavior: 'smooth' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      <PageTitle
        title={TITLES[current].title}
        sub={TITLES[current].sub}
        action={
          <>
            <ButtonLink href="/brand/dashboard" variant="secondary" size="sm">
              <LayoutDashboard size={15} strokeWidth={1.75} aria-hidden />Dashboard
            </ButtonLink>
            <Button
              variant="ghost"
              size="sm"
              // The private key lives only in this browser: leaving a real brand cannot be undone.
              onClick={() => (!session.token || window.confirm(`Leave ${session.name}? Its private key is only saved in this browser, so you will not be able to open this brand again.`)) && reset()}
              title={`Leave ${session.name} on this browser`}
            >
              <LogOut size={15} strokeWidth={1.75} aria-hidden />Not {session.name}?
            </Button>
          </>
        }
      />
      <StepIndicator current={current} reached={reached} onPick={(i) => i > 0 && go(i)} />
      <p className="sr-only" aria-live="polite">Step {current + 1} of {STEPS.length}: {STEPS[current]}</p>

      {failure ? (
        <div className="mt-8"><FailureState failure={failure} onRetry={retry} onReset={reset} /></div>
      ) : current === 1 || !profile ? (
        <LearnStep
          session={session}
          // Learning again starts from what we know: the account's website and the current profile.
          initial={{ website: website?.replace(/^https?:\/\//, '').replace(/\/$/, ''), description: profile?.valueProp, audience: profile?.audience }}
          onLearned={(p) => { setProfile(p); go(2); }}
          onFailure={setFailure}
        />
      ) : current === 2 ? (
        <ReviewStep session={session} profile={profile} onSaved={setProfile} onRelearn={() => go(1)} onNext={() => go(3)} onFailure={setFailure} />
      ) : current === 3 ? (
        <FeaturesStep session={session} onFeatures={setFeatures} onLearn={() => go(1)} onNext={() => go(4)} onFailure={setFailure} />
      ) : (
        <CampaignStep session={session} profile={profile} features={features} onFailure={setFailure} />
      )}
    </>
  );
}
