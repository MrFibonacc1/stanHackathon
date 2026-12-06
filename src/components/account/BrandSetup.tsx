'use client';

import { Clapperboard, Globe, Megaphone, MessageSquareText, Rocket, ShoppingBag, Smartphone, Sparkles, TrendingUp } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { ApiError, CAMPAIGN_CATEGORIES, api, type Account, type BusinessProfile, type OnboardingData } from '@/lib/api-client';
import { Spinner } from '@/components/ui';
import { CopyButton } from '@/components/campaigns/bits';
import { AccountsUnavailable, ErrorLine, Loading, OnboardingShell, PickTile, StepCard, StepNav, StepTitle, inputClass, textareaClass } from './OnboardingShell';
import { LearnScene, MegaphoneScene, ShopScene } from './scenes';
import { useAccount } from './useAccount';
import { accountApi } from './useAccount';

const STEPS = ['Your business', 'Tell us more', 'What you want'] as const;
const STEP_IDS = ['company', 'learn', 'wants'] as const;

const GOALS: { label: string; Icon: typeof Sparkles }[] = [
  { label: 'Brand awareness', Icon: Megaphone },
  { label: 'Sales', Icon: ShoppingBag },
  { label: 'App installs', Icon: Smartphone },
  { label: 'UGC for our ads', Icon: Clapperboard },
  { label: 'Launch a product', Icon: Rocket },
  { label: 'Grow our socials', Icon: TrendingUp },
];
/** The learned niche first, plus any other categories the brief clearly mentions. */
function guessNiches(main: string | undefined, text: string): string[] {
  const t = text.toLowerCase();
  const hits = CAMPAIGN_CATEGORIES.filter((c) => c.id !== main && (t.includes(c.id) || t.includes(c.label.toLowerCase().split(' ')[0]))).map((c) => c.id);
  return [...(main ? [main] : []), ...hits].slice(0, 3);
}

/** Likely goals from what the business told us; they can still change them. */
function guessGoals(text: string): string[] {
  const t = text.toLowerCase();
  const out: string[] = [];
  if (/\bapp\b|download|install|ios|android/.test(t)) out.push('App installs');
  if (/launch|new product|coming soon|pre-?order/.test(t)) out.push('Launch a product');
  if (/shop|store|sell|sales|order|subscription|buy|e-?commerce/.test(t)) out.push('Sales');
  if (/ugc|ads?\b|advert/.test(t)) out.push('UGC for our ads');
  if (/instagram|tiktok|followers|social/.test(t)) out.push('Grow our socials');
  if (!out.length || out.length < 2) out.unshift('Brand awareness');
  return [...new Set(out)].slice(0, 3);
}

/** The prompt a business pastes into Claude (or any AI chat that knows them). */
export const BUSINESS_PROMPT = `I'm setting up my business on Stan Campaigns, a platform that matches brands with creators for video campaigns. Using everything you know about my business (and our past chats or files), write a detailed brief with these sections:

1. Business name and website
2. What we do, in plain words (2–3 sentences)
3. Products or services, with prices if known
4. Who our customers are (age, interests, where they are)
5. What makes us different from competitors (name the competitors)
6. Our brand voice and tone
7. What we want from creators (type of videos, goals)
8. Anything creators must avoid
9. Our niche and the topics our audience follows

Only include the sections above. Leave out anything private (personal details, passwords, finances, customer data). Write it as plain text I can copy and paste.`;

type Answers = OnboardingData & {
  businessBrief?: string;
  goalsBrand?: string[];
  targetNiches?: string[];
  creatorSizes?: string[];
  platforms?: string[];
  budget?: string;
  requirements?: string;
};

export function BrandSetup() {
  const acc = useAccount();
  const router = useRouter();
  const redirect =
    acc.state === 'signed-out' ? '/signup?role=advertiser'
    : acc.state === 'ready' && acc.account.role && acc.account.role !== 'advertiser' ? acc.account.next
    : acc.state === 'ready' && acc.account.onboarded ? '/brand/dashboard'
    : null;
  useEffect(() => { if (redirect) router.replace(redirect); }, [redirect, router]);

  if (acc.state === 'loading' || redirect) return <OnboardingShell theme="business"><Loading /></OnboardingShell>;
  if (acc.state === 'unavailable') return <OnboardingShell theme="business"><AccountsUnavailable /></OnboardingShell>;
  if (acc.state === 'error' || acc.state === 'signed-out') return <OnboardingShell theme="business"><ErrorLine>{acc.state === 'error' ? acc.message : 'Please sign in.'}</ErrorLine></OnboardingShell>;
  return <BrandFlow key={acc.account.userId} account={acc.account} onAccount={acc.set} />;
}

function BrandFlow({ account, onAccount }: { account: Account; onAccount: (a: Account) => void }) {
  const router = useRouter();
  const acc = { set: onAccount };
  const [data, setData] = useState<Answers>(() => {
    const saved = account.onboarding as Answers;
    return saved;
  });
  const [step, setStep] = useState<number>(() => {
    const at = STEP_IDS.indexOf(((account.onboarding as Answers).step ?? 'company') as (typeof STEP_IDS)[number]);
    return account.advertiser ? Math.max(1, at) : 0;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = step;
  const patch = (p: Partial<Answers>) => setData((d) => ({ ...d, ...p }));

  const save = async (to: number | 'done', extra: Partial<Answers> = {}) => {
    setSaving(true);
    setError(null);
    try {
      const next = { ...data, ...extra };
      let a: Account = await accountApi.saveOnboarding({ data: { ...next, step: to === 'done' ? 'wants' : STEP_IDS[to] } });
      if (to === 'done') {
        a = await accountApi.saveOnboarding({ done: true });
        acc.set(a);
        router.replace('/brand/dashboard');
        return;
      }
      acc.set(a);
      setData(next);
      setStep(to);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409 ? 'Add your business first, then you can finish.' : err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <OnboardingShell theme="business" steps={[...STEPS]} current={current} wide={current === 1}>
      {current === 0 && <CompanyStep account={account} data={data} patch={patch} onCreated={(a) => { acc.set(a); void save(1); }} />}
      {current === 1 && <LearnStep account={account} data={data} patch={patch} onBack={() => setStep(0)} onNext={(extra) => save(2, extra)} saving={saving} error={error} />}
      {current === 2 && <WantsStep data={data} patch={patch} onBack={() => setStep(1)} onNext={() => save('done')} saving={saving} error={error} />}
    </OnboardingShell>
  );
}

/* ---------- bits ---------- */

const toggle = (list: string[] | undefined, v: string) => (list?.includes(v) ? list.filter((x) => x !== v) : [...(list ?? []), v]);

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cn('h-10 rounded-full border-2 px-4 text-[14px] font-medium transition-colors duration-150',
        on ? 'border-[var(--tone-deep)] bg-[var(--tone-bg)] text-[var(--tone-on)]' : 'border-transparent bg-surface-2/70 hover:bg-surface-2')}>
      {children}
    </button>
  );
}

/* ---------- 1. company ---------- */

function CompanyStep({ account, data, patch, onCreated }: { account: Account; data: Answers; patch: (p: Partial<Answers>) => void; onCreated: (a: Account) => void }) {
  const c = data.company ?? {};
  const setC = (p: Partial<NonNullable<Answers['company']>>) => patch({ company: { ...c, ...p } });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = (c.name ?? account.advertiser?.name ?? '').trim();

  const submit = async () => {
    if (name.length < 2) { setError('Add your business name.'); return; }
    setBusy(true);
    setError(null);
    try {
      onCreated(await accountApi.createAccountBrand({ name: name.slice(0, 80), website: c.website?.trim() || undefined }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create your business.');
      setBusy(false);
    }
  };

  return (
    <StepCard art={<ShopScene />} tone="peach">
      <StepTitle eyebrow="Step 1 of 3" title="What's your business called?" sub="Just the name and website. We'll learn the rest for you." />
      <div className="flex flex-col gap-3">
        <input aria-label="Business name" className={inputClass} value={c.name ?? ''} onChange={(e) => setC({ name: e.target.value.slice(0, 120) })} placeholder="Business name" autoComplete="organization" />
        <input aria-label="Website (optional)" className={inputClass} value={c.website ?? ''} onChange={(e) => setC({ website: e.target.value.slice(0, 120) })} placeholder="yourwebsite.com (optional)" inputMode="url" autoComplete="url" />
      </div>
      <StepNav onNext={submit} saving={busy} disabled={name.length < 2} error={error} />
    </StepCard>
  );
}

/* ---------- 2. connect: our research from the website, or one paste from Claude ---------- */

type Way = 'website' | 'claude';

function LearnStep({ account, data, patch, onBack, onNext, saving, error }: {
  account: Account; data: Answers; patch: (p: Partial<Answers>) => void; onBack: () => void; onNext: (extra: Partial<Answers>) => void; saving: boolean; error: string | null;
}) {
  const [way, setWay] = useState<Way | null>(data.businessBrief ? 'claude' : null);
  const [site, setSite] = useState(data.company?.website ?? '');
  const [learning, setLearning] = useState(false);
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [learnError, setLearnError] = useState<string | null>(null);
  const brief = data.businessBrief ?? '';
  const adv = account.advertiser;
  const name = adv?.name ?? data.company?.name ?? 'your business';

  const canRead = way === 'claude' ? brief.trim().length >= 40 : site.trim().length >= 4;

  const learn = async (): Promise<BusinessProfile | null> => {
    if (!adv || !canRead) return null;
    setLearning(true);
    setLearnError(null);
    try {
      const website = way === 'website' ? site.trim() : data.company?.website?.trim();
      const description = way === 'claude'
        ? brief.trim().slice(0, 2000)
        : `${name}. Learn what this business does from its website: ${site.trim()}.`;
      const p = await api.learnBusiness(adv.advertiserId, adv.token || undefined, { description, website: website || undefined });
      setProfile(p);
      return p;
    } catch (err) {
      setLearnError(err instanceof Error ? `We couldn't read it yet (${err.message}). You can still continue.` : 'You can still continue.');
      return null;
    } finally {
      setLearning(false);
    }
  };

  /** Continue: read it first if they haven't, then carry the niche and likely goals to the next step. */
  const next = async () => {
    const p = profile ?? (await learn());
    const text = `${brief} ${p?.valueProp ?? ''} ${p?.keywords?.join(' ') ?? ''} ${site}`;
    onNext({
      company: { ...data.company, website: way === 'website' ? site.trim() : data.company?.website, description: (p?.valueProp ?? brief.trim()).slice(0, 2000) },
      ...(!data.targetNiches?.length ? { targetNiches: guessNiches(p?.category, text) } : {}),
      ...(!data.goalsBrand?.length ? { goalsBrand: guessGoals(text), goals: guessGoals(text) } : {}),
    });
  };


  return (
    <StepCard art={<LearnScene />} tone="peach" width="mid">
      <StepTitle eyebrow="Step 2 of 3" title={`Tell us about ${name}`} sub="Pick the easiest way. Either one takes under a minute." />

      <div className="grid gap-3 sm:grid-cols-2">
        {([
          { id: 'website' as Way, title: 'Use my website', body: 'We read your site and research your niche.', Icon: Globe },
          { id: 'claude' as Way, title: 'Ask Claude', body: 'Copy our prompt into Claude, paste the answer back.', Icon: MessageSquareText },
        ]).map((o) => (
          <button key={o.id} type="button" aria-pressed={way === o.id} onClick={() => { setWay(o.id); setProfile(null); }}
            className={cn('flex items-start gap-3 rounded-[22px] border-2 p-4 text-left transition-[border-color,background-color,box-shadow] duration-200',
              way === o.id ? 'border-[var(--tone-deep)] bg-[var(--tone-bg)] text-[var(--tone-on)] shadow-[0_0_26px_-8px_var(--tone-deep)]' : 'border-transparent bg-surface-2/70 hover:bg-surface-2')}>
            <span className={cn('grid size-11 shrink-0 place-items-center rounded-2xl', way === o.id ? 'bg-[var(--tone-deep)] text-white' : 'bg-white text-[#2B2B3A] dark:bg-bg dark:text-text')}>
              <o.Icon size={20} strokeWidth={1.75} aria-hidden />
            </span>
            <span>
              <span className="block text-[15px] font-semibold">{o.title}</span>
              <span className={cn('mt-0.5 block text-[13px] leading-[1.45]', way === o.id ? 'text-[var(--tone-on)]/70' : 'text-muted')}>{o.body}</span>
            </span>
          </button>
        ))}
      </div>

      {way === 'website' && (
        <div className="mt-5 flex flex-col gap-3">
          <input aria-label="Your website" className={inputClass} value={site} onChange={(e) => { setSite(e.target.value.slice(0, 200)); setProfile(null); }} placeholder="yourwebsite.com" inputMode="url" />
        </div>
      )}

      {way === 'claude' && (
        <div className="mt-5 flex flex-col gap-4">
          <div className="rounded-[20px] bg-surface-2/60 p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[14px] font-semibold"><span className="mr-2 inline-grid size-6 place-items-center rounded-full bg-[var(--tone-deep)] text-[12px] text-white">1</span>Copy this into Claude</p>
              <div className="flex items-center gap-2">
                <a href="https://claude.ai/new" target="_blank" rel="noreferrer noopener" className="text-[13px] font-medium text-[var(--tone-ink)] underline-offset-4 hover:underline dark:text-[var(--tone-deep)]">Open Claude ↗</a>
                <CopyButton text={BUSINESS_PROMPT} label="Copy prompt" />
              </div>
            </div>
            <p className="mt-3 line-clamp-3 text-[13px] leading-[1.5] text-muted">{BUSINESS_PROMPT}</p>
            <p className="mt-2 text-[12px] text-faint">It only asks for these business details, nothing private.</p>
          </div>
          <div>
            <p className="mb-2 text-[14px] font-semibold"><span className="mr-2 inline-grid size-6 place-items-center rounded-full bg-[var(--tone-deep)] text-[12px] text-white">2</span>Paste the answer</p>
            <textarea aria-label="Claude's answer" rows={6} value={brief} onChange={(e) => { patch({ businessBrief: e.target.value.slice(0, 12000) }); setProfile(null); }} className={textareaClass} placeholder="Paste the whole answer here…" />
          </div>
        </div>
      )}

      {way && !profile && (
        <div className="mt-5 flex justify-center">
          <button type="button" onClick={learn} disabled={!canRead || learning || !adv}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-[#2B2B3A] px-5 text-[14px] font-semibold text-white disabled:opacity-40 dark:bg-white dark:text-[#2B2B3A]">
            {learning ? <Spinner size={14} /> : <Sparkles size={15} aria-hidden />}{learning ? 'Reading…' : way === 'website' ? 'Preview what we learn' : 'Preview what we learn'}
          </button>
        </div>
      )}

      {profile && (
        <div className="mt-5 rounded-[22px] bg-[var(--tone-bg)] p-5 text-[#2B2B3A]">
          <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-[var(--tone-on)] opacity-60">What we learned</p>
          <p className="mt-2 text-[15px] leading-[1.55]">{profile.valueProp}</p>
          <div className="mt-3 flex flex-wrap gap-2 text-[13px]">
            <span className="rounded-full bg-[var(--tone-chip)] px-3 py-1">{CAMPAIGN_CATEGORIES.find((c) => c.id === profile.category)?.label ?? profile.category} · {profile.subNiche}</span>
            <span className="rounded-full bg-[var(--tone-chip)] px-3 py-1">For {profile.audience}</span>
          </div>
        </div>
      )}
      {learnError && <div className="mt-4"><ErrorLine>{learnError}</ErrorLine></div>}
      <StepNav onBack={onBack} onNext={next} nextLabel={learning ? 'Reading…' : 'Continue'} disabled={!canRead || learning} hint="Pick a way and fill it in to continue." saving={saving} error={error} />
    </StepCard>
  );
}

/* ---------- 3. what you want ---------- */

/** Shows the niches we found first; the rest stay one tap away. */
function NicheChooser({ picked, onToggle }: { picked: string[]; onToggle: (id: string) => void }) {
  const [more, setMore] = useState(picked.length === 0);
  const found = CAMPAIGN_CATEGORIES.filter((c) => picked.includes(c.id));
  const rest = CAMPAIGN_CATEGORIES.filter((c) => !picked.includes(c.id));
  return (
    <div className="mt-7">
      <p className="text-[13px] font-semibold">{found.length ? 'Your niches' : 'Pick your niches'}</p>
      <p className="mb-3 mt-0.5 text-[13px] text-muted">
        {found.length ? 'We picked these from what you told us. Tap to remove, or add more.' : 'We could not tell from what you shared. Pick one or more.'}
      </p>
      <div className="flex flex-wrap gap-2">
        {found.map((c) => <Chip key={c.id} on onClick={() => onToggle(c.id)}>{c.label} ✕</Chip>)}
        {!more && (
          <button type="button" onClick={() => setMore(true)} className="h-10 rounded-full border-2 border-dashed border-border-strong px-4 text-[14px] font-medium text-muted hover:text-text">+ Add more</button>
        )}
      </div>
      {more && (
        <div className="mt-3 flex flex-wrap gap-2">
          {rest.map((c) => <Chip key={c.id} on={false} onClick={() => onToggle(c.id)}>{c.label}</Chip>)}
        </div>
      )}
    </div>
  );
}

function WantsStep({ data, patch, onBack, onNext, saving, error }: { data: Answers; patch: (p: Partial<Answers>) => void; onBack: () => void; onNext: () => void; saving: boolean; error: string | null }) {
  const ok = (data.goalsBrand?.length ?? 0) > 0 && (data.targetNiches?.length ?? 0) > 0;
  return (
    <StepCard art={<MegaphoneScene />} tone="peach" width="mid">
      <StepTitle eyebrow="Step 3 of 3" title="What do you want from creators?" sub="We filled this in from what you told us. Change anything that looks off." />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {GOALS.map(({ label, Icon }) => (
          <PickTile key={label} on={!!data.goalsBrand?.includes(label)} icon={<Icon size={20} strokeWidth={1.75} aria-hidden />} label={label}
            onClick={() => patch({ goalsBrand: toggle(data.goalsBrand, label), goals: toggle(data.goalsBrand, label) })} />
        ))}
      </div>
      <NicheChooser picked={data.targetNiches ?? []} onToggle={(id) => patch({ targetNiches: toggle(data.targetNiches, id) })} />
      <StepNav onBack={onBack} onNext={onNext} nextLabel="Finish" disabled={!ok} hint="Pick at least one goal and one niche." saving={saving} error={error} />
    </StepCard>
  );
}
