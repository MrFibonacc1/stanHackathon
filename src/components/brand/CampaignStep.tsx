'use client';

import { ArrowRight, CheckCircle2, LayoutDashboard, Wallet } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import {
  CAMPAIGN_CATEGORIES, api,
  type AdvertiserSession, type BusinessProfile, type Campaign, type CampaignCategoryId, type CampaignPlatform,
  type NewAdvertiserCampaign, type PayoutModel, type ViralFeature,
} from '@/lib/api-client';
import { Button, ButtonLink, Card, Input, PillButton } from '@/components/ui';
import { CoverPicker, type CoverValue } from '@/components/campaigns/CoverPicker';
import { cn } from '@/components/ui/cn';
import { Field, InlineError, Notice, areaClass, selectClass } from './bits';
import { FeatureCard } from './FeaturesStep';
import { classify, compact, money, tok, type Failure } from './session';

const PLATFORMS: { id: CampaignPlatform; label: string }[] = [
  { id: 'tiktok', label: 'TikTok' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'x', label: 'X' },
];

type Team = '1' | '2' | '3' | '4' | '5' | 'auto';

const num = (s: string) => {
  const n = Number(s.replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? n : NaN;
};

function plural(n: number, one: string, many = `${one}s`) {
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
}

/** The one-line plan, e.g. "$3,000 budget · 3 creators · $1,000 each". */
export function planSummary(budget: number, model: PayoutModel, per: number, team: Team): string | null {
  if (!(budget > 0) || !(per > 0)) return null;
  const parts = [`${money(budget)} budget`];
  if (model === 'fixed_per_creator') {
    const slots = Math.floor(budget / per + 1e-9);
    if (team === 'auto') parts.push(plural(slots, 'spot'), `${money(per)} each, team size set by trends`);
    else if (team === '1') parts.push(plural(slots, 'creator'), `${money(per)} each`);
    else {
      // The amount is per creator (as the server pays it): a team of N earns N times it.
      const size = Number(team);
      const teams = Math.floor(budget / (per * size) + 1e-9);
      parts.push(plural(teams, `team of ${size}`, `teams of ${size}`), `${money(per)} each (${money(per * size)} per team)`);
    }
  } else {
    parts.push(`${money(per)} per 1,000 views`, `up to ${compact((budget / per) * 1000)} views`);
    if (team === 'auto') parts.push('team size set by trends');
    else if (team !== '1') parts.push(`teams of ${team}, split evenly`);
  }
  return parts.join(' · ');
}

/** Step 5: a campaign with a fixed budget. Nothing is charged: the budget is a recorded commitment. */
export function CampaignStep({ session, profile, features, onFailure }: {
  session: AdvertiserSession;
  profile: BusinessProfile | null;
  features: ViralFeature[];
  onFailure: (f: Failure) => void;
}) {
  const [title, setTitle] = useState('');
  const [brief, setBrief] = useState(() => (features[0] ? `${features[0].campaignHook}` : ''));
  const [category, setCategory] = useState<CampaignCategoryId>(profile?.category ?? 'food');
  const [platforms, setPlatforms] = useState<CampaignPlatform[]>(['tiktok', 'instagram']);
  const [budget, setBudget] = useState('3000');
  const [model, setModel] = useState<PayoutModel>('fixed_per_creator');
  const [fixed, setFixed] = useState('1000');
  const [rate, setRate] = useState('2');
  const [team, setTeam] = useState<Team>('1');
  const [deadline, setDeadline] = useState('');
  const [minCredit, setMinCredit] = useState('');
  const [cover, setCover] = useState<CoverValue | null>(null);
  const [coverBusy, setCoverBusy] = useState(false);
  const identity = useMemo(() => ({ advertiserId: session.advertiserId, token: tok(session) }), [session]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ campaign: Campaign; viralFeatures: ViralFeature[] } | null>(null);
  const [today] = useState(() => new Date().toISOString().slice(0, 10));

  const b = num(budget);
  const per = model === 'fixed_per_creator' ? num(fixed) : num(rate);
  const summary = useMemo(() => planSummary(b, model, per, team), [b, model, per, team]);

  const togglePlatform = (p: CampaignPlatform) =>
    setPlatforms((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));

  const validate = (): string | null => {
    if (title.trim().length < 3) return 'Give the campaign a title.';
    if (brief.trim().length < 20) return 'Write a short brief for creators (at least 20 characters).';
    if (!platforms.length) return 'Pick at least one platform.';
    if (!(b >= 50)) return 'Set a budget of at least $50.';
    if (b > 1_000_000) return 'Budgets above $1,000,000 are not supported in the demo.';
    if (model === 'fixed_per_creator') {
      if (!(per > 0)) return 'Set how much each creator gets.';
      if (per > b) return 'The amount per creator is more than the whole budget.';
      if (team !== '1' && team !== 'auto' && per * Number(team) > b) return `A team of ${team} at ${money(per)} each costs ${money(per * Number(team))}, more than the whole budget.`;
    } else if (!(per > 0) || per > 1000) return 'Set a rate per 1,000 views between $0.01 and $1,000.';
    if (minCredit) {
      const m = num(minCredit);
      if (!(m >= 300 && m <= 850)) return 'A minimum credit score must be between 300 and 850.';
    }
    if (deadline && deadline < today) return 'The deadline is in the past.';
    return null;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (coverBusy) return;
    const problem = validate();
    if (problem) return setError(problem);
    // The server takes coverUrl/coverSource on create (not yet on the shared request type).
    const body: NewAdvertiserCampaign & Partial<Pick<Campaign, 'coverUrl' | 'coverSource'>> = {
      title: title.trim().slice(0, 120),
      brief: brief.trim().slice(0, 1500),
      category,
      platforms,
      budget: Math.round(b * 100) / 100,
      payoutModel: model,
      ...(model === 'fixed_per_creator' ? { fixedPerCreator: Math.round(per * 100) / 100 } : { ratePer1k: Math.round(per * 100) / 100 }),
      teamSize: team === 'auto' ? 'auto' : Number(team),
      ...(deadline ? { deadline } : {}),
      ...(minCredit ? { minCreditScore: Math.round(num(minCredit)) } : {}),
      ...(cover ? { coverUrl: cover.coverUrl, coverSource: cover.coverSource } : {}),
    };
    setBusy(true);
    setError(null);
    try {
      setDone(await api.createAdvertiserCampaign(session.advertiserId, tok(session), body));
    } catch (err) {
      const f = await classify(err, 'Could not create the campaign.');
      if (f.kind === 'error') setError(f.message);
      else onFailure(f);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    const top = (done.viralFeatures.length ? done.viralFeatures : features).slice(0, 3);
    return (
      <div className="mt-8 flex flex-col gap-5">
        <Card className="sm:p-7">
          <div className="flex items-start gap-3">
            <CheckCircle2 size={24} strokeWidth={1.75} className="mt-0.5 shrink-0 text-success" aria-hidden />
            <div className="min-w-0">
              <h2 className="text-[20px] font-semibold tracking-[-0.02em]">{done.campaign.title} is live for creators</h2>
              <p className="mt-1 text-[14px] leading-[21px] text-muted">
                It now shows on the creator Campaigns board. {summary ?? ''}
              </p>
              <p className="mt-2 text-[13px] text-muted">No money moved. The budget is recorded as a commitment.</p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <ButtonLink href={`/campaigns/${encodeURIComponent(done.campaign.id)}`}>
              Open campaign page<ArrowRight size={16} strokeWidth={1.75} aria-hidden />
            </ButtonLink>
            <ButtonLink href="/brand/dashboard" variant="secondary">
              <LayoutDashboard size={16} strokeWidth={1.75} aria-hidden />Dashboard
            </ButtonLink>
            <Button variant="ghost" onClick={() => { setDone(null); setTitle(''); setCover(null); }}>Create another</Button>
          </div>
        </Card>
        {top.length > 0 && (
          <div>
            <p className="label-caps mb-3">Features to build alongside this campaign</p>
            <ul className="grid gap-3 md:grid-cols-3">
              {top.map((f) => <FeatureCard key={f.id} feature={f} compactCard />)}
            </ul>
          </div>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="flex min-w-0 flex-col gap-5">
        <Card className="flex flex-col gap-4 sm:p-7">
          <h2 className="text-[18px] font-semibold tracking-[-0.02em]">The campaign</h2>
          <Input label="Title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Your morning cup, filmed" maxLength={120} />
          <Field label="Brief for creators" hint="What to make, the hook, anything to avoid.">
            {(id) => (
              <textarea id={id} value={brief} onChange={(e) => setBrief(e.target.value)} rows={4} maxLength={1500} className={`${areaClass} resize-y`}
                placeholder="Show a slow morning routine built around our beans…" />
            )}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category">
              {(id) => (
                <select id={id} value={category} onChange={(e) => setCategory(e.target.value as CampaignCategoryId)} className={selectClass}>
                  {CAMPAIGN_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              )}
            </Field>
            <Input label="Deadline (optional)" type="date" min={today} value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </div>
          <fieldset>
            <legend className="mb-2 text-[13px] font-medium">Platforms</legend>
            <div className="flex flex-wrap gap-2">
              {PLATFORMS.map((p) => (
                <PillButton key={p.id} size="sm" selected={platforms.includes(p.id)} onClick={() => togglePlatform(p.id)}>{p.label}</PillButton>
              ))}
            </div>
          </fieldset>
        </Card>

        <Card className="flex flex-col gap-4 sm:p-7">
          <div>
            <h2 className="text-[18px] font-semibold tracking-[-0.02em]">Cover image <span className="text-[14px] font-normal text-faint">· optional</span></h2>
            <p className="mt-1 text-[13px] leading-[18px] text-muted">Shown on the creator Campaigns board and the campaign page.</p>
          </div>
          <CoverPicker
            value={cover}
            onChange={setCover}
            onBusyChange={setCoverBusy}
            identity={identity}
            brand={session.name}
            category={category}
            niche={CAMPAIGN_CATEGORIES.find((c) => c.id === category)?.field ?? 'creator_media'}
          />
        </Card>

        <Card className="flex flex-col gap-4 sm:p-7">
          <h2 className="text-[18px] font-semibold tracking-[-0.02em]">Budget and payout</h2>
          <Input label="Total budget" prefix="$" inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} hint="A fixed amount for the whole campaign." />
          <fieldset>
            <legend className="mb-2 text-[13px] font-medium">How creators are paid</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {([
                ['fixed_per_creator', 'Fixed amount per creator', 'Each creator gets a set amount, teammates included.'],
                ['per_1k_views', 'Per 1,000 views', 'Pay for reach until the budget runs out.'],
              ] as const).map(([id, label, sub]) => (
                <label key={id} className={cn(
                  'flex cursor-pointer gap-3 rounded-md border p-3.5 transition-colors duration-150',
                  model === id ? 'border-primary bg-surface-2' : 'border-border hover:bg-surface-2',
                )}>
                  <input type="radio" name="payout" value={id} checked={model === id} onChange={() => setModel(id)} className="mt-1 accent-[var(--primary)]" />
                  <span className="min-w-0">
                    <span className="block text-[14px] font-medium">{label}</span>
                    <span className="block text-[13px] leading-[18px] text-muted">{sub}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            {model === 'fixed_per_creator' ? (
              <Input label="Per creator" prefix="$" inputMode="decimal" value={fixed} onChange={(e) => setFixed(e.target.value)} />
            ) : (
              <Input label="Rate per 1,000 views" prefix="$" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
            )}
            <Field label="Team size" hint={team === 'auto' ? 'We pick 1-5 from what is trending in the niche.' : team === '1' ? 'One creator per spot.' : 'Each teammate gets the per-creator amount.'}>
              {(id) => (
                <select id={id} value={team} onChange={(e) => setTeam(e.target.value as Team)} className={selectClass}>
                  <option value="1">Solo creators</option>
                  {[2, 3, 4, 5].map((n) => <option key={n} value={String(n)}>Teams of {n}</option>)}
                  <option value="auto">Auto (let trends decide)</option>
                </select>
              )}
            </Field>
          </div>
          <Input
            label="Minimum creator credit score (optional)"
            inputMode="numeric"
            value={minCredit}
            onChange={(e) => setMinCredit(e.target.value)}
            placeholder="e.g. 650"
            hint="300-850. New creators start at 600. Everyone still sees the campaign."
          />
        </Card>
      </div>

      <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
        <Card padded={false} className="p-5">
          <p className="label-caps">Summary</p>
          <p className="mt-2 text-[17px] font-semibold leading-6 tracking-[-0.015em]" aria-live="polite">
            {summary ?? <span className="text-faint">Set a budget and payout</span>}
          </p>
          {platforms.length > 0 && (
            <p className="mt-2 text-[13px] text-muted">
              On {platforms.map((p) => PLATFORMS.find((x) => x.id === p)?.label).join(', ')}
              {deadline ? ` · until ${new Date(deadline + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}
            </p>
          )}
          {error && <div className="mt-4"><InlineError>{error}</InlineError></div>}
          <Button type="submit" size="lg" className="mt-5 w-full" disabled={busy || coverBusy}>
            {busy ? 'Creating…' : coverBusy ? 'Finishing the cover…' : 'Create campaign'}
          </Button>
        </Card>
        <Notice icon={<Wallet />}>
          <strong className="font-medium text-text">No money moves yet. No card details.</strong> Budgets are commitments for the demo.
        </Notice>
        {features.length > 0 && (
          <div>
            <p className="label-caps mb-2">Pairs well with</p>
            <ul className="flex flex-col gap-2">
              {features.slice(0, 3).map((f) => (
                <li key={f.id}>
                  <button
                    type="button"
                    onClick={() => setBrief(f.campaignHook)}
                    className="w-full rounded-md border border-border bg-surface px-3.5 py-2.5 text-left text-[13px] leading-[18px] shadow-sm hover:bg-surface-2"
                  >
                    <span className="block font-medium text-text">{f.title}</span>
                    <span className="mt-0.5 block text-muted">Use its hook as the brief</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>
    </form>
  );
}
