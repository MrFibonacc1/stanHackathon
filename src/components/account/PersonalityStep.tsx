'use client';

import { ExternalLink, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { isDemo } from './useAccount';
import { api, readIdentity, type PersonalityProfile, type PersonalityTest, type StoredIdentity } from '@/lib/api-client';
import { Button, Spinner } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { TraitBars, forgetPersonality } from '@/components/personality/Personality';
import { ErrorLine, StepCard, StepNav, StepTitle, inputClass } from './OnboardingShell';
import { PersonalityScene } from './scenes';

type Mode = 'test' | 'bigfive' | 'mbti';
const MODES: { id: Mode; label: string }[] = [
  { id: 'test', label: 'Take the test (3 min)' },
  { id: 'bigfive', label: 'I know my Big Five scores' },
  { id: 'mbti', label: 'I have a 16Personalities type' },
];
const PAGE = 5;
const MBTI_RE = /^[EI][NS][FT][JP](-[AT])?$/;

const SLIDERS = [
  { key: 'openness', label: 'Openness' },
  { key: 'conscientiousness', label: 'Conscientiousness' },
  { key: 'extraversion', label: 'Extraversion' },
  { key: 'agreeableness', label: 'Agreeableness' },
  { key: 'emotionalStability', label: 'Emotional stability' },
] as const;
type SliderKey = (typeof SLIDERS)[number]['key'];

/** What the onboarding answers keep about the result. */
export interface PersonalitySummary { archetype: string; secondary?: string }

export function PersonalityStep({ member, onBack, onSkip, onDone, saving, error }: {
  member: StoredIdentity | null;
  onBack: () => void;
  onSkip: () => void;
  onDone: (r: PersonalitySummary) => void;
  saving: boolean;
  error: string | null;
}) {
  // The demo login never saves a result (and never reads your real identity from this browser).
  const [demo] = useState(isDemo);
  const [who] = useState(() => (demo ? null : member ?? readIdentity()));
  const [test, setTest] = useState<PersonalityTest | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('test');
  const [page, setPage] = useState(0);
  const [answers, setAnswers] = useState<Record<string, 1 | 2 | 3 | 4 | 5>>({});
  const [scores, setScores] = useState<Record<SliderKey, number>>({ openness: 50, conscientiousness: 50, extraversion: 50, agreeableness: 50, emotionalStability: 50 });
  const [mbti, setMbti] = useState('');
  const [profile, setProfile] = useState<PersonalityProfile | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    api.personalityTest().then((t) => { if (alive) setTest(t); }).catch(() => { if (alive) setLoadError('Could not load the test. You can skip for now.'); });
    // Already have a profile (came back to this step)? Show it.
    if (who) api.personality(who.uploaderId).then((r) => { if (alive && r.profile && r.profile.source !== 'demo') setProfile(r.profile); }).catch(() => {});
    return () => { alive = false; };
  }, [who]);

  const questions = test?.questions ?? [];
  const pages = Math.max(1, Math.ceil(questions.length / PAGE));
  const shown = questions.slice(page * PAGE, page * PAGE + PAGE);
  const answered = questions.filter((q) => answers[q.id]).length;
  const pageDone = shown.every((q) => answers[q.id]);
  const allDone = questions.length > 0 && answered === questions.length;
  const mbtiClean = mbti.trim().toUpperCase();
  const mbtiOk = MBTI_RE.test(mbtiClean);

  const goPage = (p: number) => {
    setPage(p);
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const submit = async () => {
    if (!who) { setSendError('Connect your account first.'); return; }
    setSending(true);
    setSendError(null);
    try {
      const base = { viewer: who.uploaderId, token: who.deleteToken || undefined };
      const p = await api.savePersonality(
        mode === 'test' ? { ...base, answers }
        : mode === 'bigfive' ? { ...base, bigFive: scores }
        : { ...base, mbti: mbtiClean },
      );
      forgetPersonality(who.uploaderId);
      setProfile(p);
      topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Could not save. Try again.');
    } finally {
      setSending(false);
    }
  };

  const skip = <Button variant="ghost" size="lg" onClick={onSkip} disabled={saving}>Skip for now</Button>;

  /* ---------- result ---------- */
  if (profile) {
    return (
      <StepCard art={<PersonalityScene />} tone="rose" width="mid">
        <div ref={topRef} className="scroll-mt-6" />
        <StepTitle eyebrow="Step 4 of 4 · optional" title="Your creator personality" sub="We use it to pair you with people who complement you." />
        <div className="rounded-[24px] bg-[var(--tone-bg)] p-6 text-[#2B2B3A]">
          <div className="text-center">
            <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[var(--tone-ink)]">You are</p>
            <p className="mt-1 text-[30px] font-bold leading-[1.1] tracking-[-0.035em]">{profile.archetype}</p>
            {profile.secondary && profile.secondary !== profile.archetype && <p className="mt-1 text-[14px] text-[var(--tone-on)] opacity-75">with a side of {profile.secondary}</p>}
            {profile.approximate && (
              <p className="mt-2 inline-flex rounded-full bg-[var(--tone-chip)] px-3 py-1 text-[12px] font-medium">Estimated from your type{profile.mbti ? ` (${profile.mbti})` : ''}</p>
            )}
            <p className="mx-auto mt-3 max-w-[460px] text-[15px] leading-[1.55] [text-wrap:pretty]">{profile.summary}</p>
            {profile.strengths.length > 0 && (
              <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                {profile.strengths.map((s) => <span key={s} className="rounded-full bg-[var(--tone-chip)] px-3 py-1 text-[13px] font-medium">{s}</span>)}
              </div>
            )}
          </div>
          <TraitBars bigFive={profile.bigFive} className="mx-auto mt-6 max-w-[440px] rounded-[20px] bg-[var(--tone-chip)] p-4" />
        </div>
        <div className="mt-3 text-center">
          <button type="button" onClick={() => { setProfile(null); setPage(0); }} className="inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-text">
            <RotateCcw size={13} aria-hidden />Redo it
          </button>
        </div>
        <StepNav onBack={onBack} onNext={() => onDone({ archetype: profile.archetype, secondary: profile.secondary })} nextLabel="Finish" saving={saving} error={error} />
      </StepCard>
    );
  }

  /* ---------- entry ---------- */
  const isTest = mode === 'test';
  const lastPage = page >= pages - 1;
  const next =
    isTest ? (lastPage ? { label: 'See my result', ok: allDone, saves: true } : { label: 'Next', ok: pageDone, saves: false })
    : mode === 'bigfive' ? { label: 'Save my scores', ok: true, saves: true }
    : { label: 'Save my type', ok: mbtiOk, saves: true };
  const links = (test?.imports ?? []).filter((i) => (mode === 'mbti' ? i.kind === 'mbti' : i.kind === 'bigfive'));

  return (
    <StepCard art={<PersonalityScene />} tone="rose" width="mid">
      <div ref={topRef} className="scroll-mt-6" />
      <StepTitle eyebrow="Step 4 of 4 · optional" title="Your creator personality" sub="A real Big Five test. We use it to pair you with people who work well with you." />

      <div role="tablist" aria-label="How to add your personality" className="flex flex-wrap justify-center gap-2">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={mode === m.id}
            onClick={() => { setMode(m.id); setSendError(null); }}
            className={cn('h-10 rounded-full px-4 text-[13px] font-semibold transition-[background-color,color,box-shadow] duration-150',
              mode === m.id ? 'bg-[var(--tone-deep)] text-white shadow-[0_8px_20px_-10px_var(--tone-deep)]' : 'bg-surface-2/70 text-text hover:bg-surface-2')}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="mt-6" role="tabpanel">
        {!test && !loadError && <div className="flex justify-center py-10"><Spinner size={18} /></div>}
        {loadError && <ErrorLine>{loadError}</ErrorLine>}

        {test && isTest && (
          <>
            <div className="flex items-center gap-3">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuemin={0} aria-valuemax={questions.length} aria-valuenow={answered} aria-label="Questions answered">
                <div className="h-full rounded-full bg-[var(--tone-deep)] transition-[width] duration-300" style={{ width: `${(answered / Math.max(1, questions.length)) * 100}%` }} />
              </div>
              <span className="font-mono text-[12px] tabular-nums text-muted">{answered}/{questions.length}</span>
            </div>
            {page === 0 && <p className="mt-3 text-center text-[13px] leading-[1.5] text-muted">{test.intro}</p>}
            <ol className="mt-4 flex flex-col gap-3">
              {shown.map((q) => (
                <li key={q.id} className="rounded-[20px] bg-surface-2/40 p-4">
                  <p className="text-[15px] font-medium"><span className="mr-2 font-mono text-[12px] text-faint">{String(q.id).padStart(2, '0')}</span>I {q.text.charAt(0).toLowerCase() + q.text.slice(1)}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label={q.text}>
                    {test.scale.map((label, i) => {
                      const v = (i + 1) as 1 | 2 | 3 | 4 | 5;
                      const on = answers[q.id] === v;
                      return (
                        <button key={label} type="button" role="radio" aria-checked={on} onClick={() => setAnswers((a) => ({ ...a, [q.id]: v }))}
                          className={cn('h-9 rounded-full border-2 px-3 text-[13px] font-medium transition-colors duration-150',
                            on ? 'border-[var(--tone-deep)] bg-[var(--tone-bg)] text-[var(--tone-on)]' : 'border-transparent bg-surface-2/70 hover:bg-surface-2')}>
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-center text-[12px] text-faint">Page {page + 1} of {pages}</p>
          </>
        )}

        {test && mode === 'bigfive' && (
          <>
            <p className="text-center text-[13px] leading-[1.5] text-muted">Enter your percentages from another Big Five test.</p>
            <div className="mt-4 flex flex-col gap-4 rounded-[20px] bg-surface-2/40 p-5">
              {SLIDERS.map((s) => (
                <label key={s.key} className="block">
                  <span className="flex items-baseline justify-between text-[14px] font-medium">
                    {s.label}<span className="font-mono text-[13px] tabular-nums text-muted">{scores[s.key]}</span>
                  </span>
                  <input
                    type="range" min={0} max={100} step={1} value={scores[s.key]}
                    onChange={(e) => setScores((v) => ({ ...v, [s.key]: Number(e.target.value) }))}
                    className="mt-2 w-full accent-[var(--tone-deep)]"
                  />
                </label>
              ))}
            </div>
            <p className="mt-2 text-center text-[12px] text-faint">If your test shows neuroticism, use 100 minus that number.</p>
          </>
        )}

        {test && mode === 'mbti' && (
          <div className="mx-auto max-w-[360px]">
            <p className="text-center text-[13px] leading-[1.5] text-muted">Your four-letter type, with -A or -T if you have it.</p>
            <input
              aria-label="Your 16Personalities type"
              value={mbti}
              onChange={(e) => setMbti(e.target.value.toUpperCase().slice(0, 6))}
              onKeyDown={(e) => { if (e.key === 'Enter' && mbtiOk) submit(); }}
              placeholder="ENFP-T"
              className={cn(inputClass, 'mt-4 text-center font-mono text-[18px] tracking-[0.12em]')}
            />
            {mbti.trim() && !mbtiOk && <p className="mt-2 text-center text-[12px] text-danger">Use a type like ENFP or ENFP-T.</p>}
            <p className="mt-2 text-center text-[12px] text-faint">We estimate your Big Five from it.</p>
          </div>
        )}

        {test && links.length > 0 && (
          <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1.5">
            <span className="text-[12px] text-faint">Don&apos;t know yours?</span>
            {links.map((l) => (
              <a key={l.url} href={l.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--tone-ink)] underline-offset-2 hover:underline">
                {l.label}<ExternalLink size={11} aria-hidden />
              </a>
            ))}
          </div>
        )}
      </div>

      {(sendError || (!who && test && !demo)) && <div className="mt-4"><ErrorLine>{sendError ?? 'Connect your account first to save a result.'}</ErrorLine></div>}
      <StepNav
        onBack={isTest && page > 0 ? () => goPage(page - 1) : onBack}
        onNext={() => { if (next.saves) { if (demo) onSkip(); else void submit(); } else goPage(page + 1); }}
        nextLabel={sending ? 'Working it out…' : next.label}
        disabled={!test || (!next.ok && !demo) || sending || (!who && next.saves && !demo)}
        hint={isTest ? 'Answer every statement to continue.' : null}
        saving={saving}
        error={error}
        extra={skip}
      />
    </StepCard>
  );
}
