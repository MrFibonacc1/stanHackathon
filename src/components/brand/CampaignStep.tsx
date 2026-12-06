'use client';

import { ArrowRight, CheckCircle2, ChevronDown, LayoutDashboard, Wallet } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import {
  CAMPAIGN_CATEGORIES, api,
  type AdvertiserSession, type BusinessProfile, type Campaign, type CampaignCategoryId, type CampaignPlatform,
  type NewAdvertiserCampaign, type PayoutModel, type ViralFeature,
} from '@/lib/api-client';
import { Button, ButtonLink, Card, Input } from '@/components/ui';
import { CoverPicker, type CoverValue } from '@/components/campaigns/CoverPicker';
import { cn } from '@/components/ui/cn';
import { Field, InlineError, areaClass, selectClass } from './bits';
import { FeatureCard } from './FeaturesStep';
import { classify, compact, money, tok, type Failure } from './session';

const PLATFORMS: { id: CampaignPlatform; label: string }[] = [
  { id: 'tiktok', label: 'TikTok' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'x', label: 'X' },
];

type Team = '1' | '2' | '3' | '4' | '5' | 'auto';
type RateRow = { on: boolean; rate: string; min: string; max: string };

function RateInput({ label, short, value, disabled, onChange }: { label: string; short: string; value: string; disabled: boolean; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] text-muted sm:hidden">{short}</span>
      <span className={cn('flex h-10 items-center rounded-md border border-border bg-surface px-2.5 focus-within:border-accent', disabled && 'opacity-50')}>
        <span className="pr-1 text-faint">$</span>
        <input aria-label={label} inputMode="decimal" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}
          className="w-full min-w-0 bg-transparent text-[14px] tabular-nums outline-none" />
      </span>
    </label>
  );
}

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
export interface CampaignPrefill {
  /** The brand or product this campaign is for (each campaign can be a different one). */
  brand?: string;
  title?: string;
  brief?: string;
  category?: CampaignCategoryId;
  platforms?: CampaignPlatform[];
  ratePer1k?: number;
  deadline?: string | null;
}

export function CampaignStep({ session, profile, features, onFailure, prefill, onCreated }: {
  session: AdvertiserSession;
  profile: BusinessProfile | null;
  features: ViralFeature[];
  onFailure: (f: Failure) => void;
  /** Answers filled in from a pasted Claude brief (remount with a new key to apply). */
  prefill?: CampaignPrefill;
  /** Called after the campaign is published (onboarding moves on instead of showing the success card). */
  onCreated?: (campaign: Campaign) => void;
}) {
  const [brandName, setBrandName] = useState(prefill?.brand ?? '');
  const [title, setTitle] = useState(prefill?.title ?? '');
  const [brief, setBrief] = useState(() => prefill?.brief ?? (features[0] ? `${features[0].campaignHook}` : ''));
  const [category, setCategory] = useState<CampaignCategoryId>(prefill?.category ?? profile?.category ?? 'food');
  const [rates, setRates] = useState<Record<CampaignPlatform, RateRow>>(() => {
    const on = (p: CampaignPlatform, d: boolean) => (prefill?.platforms?.length ? prefill.platforms.includes(p) : d);
    const r = prefill?.ratePer1k ? String(prefill.ratePer1k) : null;
    return {
      tiktok: { on: on('tiktok', true), rate: r ?? '2', min: '5', max: '500' },
      instagram: { on: on('instagram', true), rate: r ?? '2', min: '5', max: '500' },
      youtube: { on: on('youtube', false), rate: r ?? '2', min: '5', max: '500' },
      x: { on: on('x', false), rate: r ?? '1', min: '5', max: '250' },
    };
  });
  const platforms = PLATFORMS.filter((p) => rates[p.id].on).map((p) => p.id);
  const [advanced, setAdvanced] = useState(false);
  const setRate = (p: CampaignPlatform, patch: Partial<RateRow>) => setRates((r) => ({ ...r, [p]: { ...r[p], ...patch } }));
  const [budget, setBudget] = useState('3000');
  // Per-view payout by default; a fixed amount per creator is an advanced option.
  const [fixedOn, setFixedOn] = useState(false);
  const model: PayoutModel = fixedOn ? 'fixed_per_creator' : 'per_1k_views';
  const [fixed, setFixed] = useState('1000');
  const [team, setTeam] = useState<Team>('1');
  const [deadline, setDeadline] = useState(prefill?.deadline ?? '');
  const [minCredit, setMinCredit] = useState('');
  const [cover, setCover] = useState<CoverValue | null>(null);
  const [coverBusy, setCoverBusy] = useState(false);
  const identity = useMemo(() => ({ advertiserId: session.advertiserId, token: tok(session) }), [session]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ campaign: Campaign; viralFeatures: ViralFeature[] } | null>(null);
  const [today] = useState(() => new Date().toISOString().slice(0, 10));

  const b = num(budget);
  const topRate = Math.max(0, ...platforms.map((p) => num(rates[p].rate)).filter((n) => n > 0));
  const per = model === 'fixed_per_creator' ? num(fixed) : topRate;
  const summary = useMemo(() => planSummary(b, model, per, team), [b, model, per, team]);

  const validate = (): string | null => {
    if (title.trim().length < 3) return 'Give the campaign a title.';
    if (brief.trim().length < 20) return 'Write a short brief for creators (at least 20 characters).';
    if (!platforms.length) return 'Turn on at least one platform.';
    for (const p of platforms) {
      const r = rates[p];
      const label = PLATFORMS.find((x) => x.id === p)?.label;
      if (!(num(r.rate) > 0) || num(r.rate) > 1000) return `${label}: set a rate per 1,000 views between $0.01 and $1,000.`;
      if (r.min && !(num(r.min) >= 0)) return `${label}: the minimum must be a number.`;
      if (r.max && !(num(r.max) > 0)) return `${label}: the maximum must be more than $0.`;
      if (r.min && r.max && num(r.min) > num(r.max)) return `${label}: the minimum is more than the maximum.`;
      if (r.max && num(r.max) > b) return `${label}: the maximum per creator is more than the whole budget.`;
    }
    if (!(b >= 50)) return 'Set a budget of at least $50.';
    if (b > 1_000_000) return 'Budgets above $1,000,000 are not supported in the demo.';
    if (model === 'fixed_per_creator') {
      if (!(per > 0)) return 'Set how much each creator gets.';
      if (per > b) return 'The amount per creator is more than the whole budget.';
      if (team !== '1' && team !== 'auto' && per * Number(team) > b) return `A team of ${team} at ${money(per)} each costs ${money(per * Number(team))}, more than the whole budget.`;
    }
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
    const platformRates = platforms.map((p) => ({
      platform: p,
      ratePer1k: Math.round(num(rates[p].rate) * 100) / 100,
      ...(rates[p].min ? { minUsd: Math.round(num(rates[p].min) * 100) / 100 } : {}),
      ...(rates[p].max ? { maxUsd: Math.round(num(rates[p].max) * 100) / 100 } : {}),
    }));
    const brandTrim = brandName.trim().slice(0, 80);
    const body: NewAdvertiserCampaign = {
      ...(brandTrim.length >= 2 ? { brand: brandTrim } : {}),
      platformRates,
      title: title.trim().slice(0, 120),
      brief: brief.trim().slice(0, 1500),
      category,
      platforms,
      budget: Math.round(b * 100) / 100,
      payoutModel: model,
      ratePer1k: Math.round(topRate * 100) / 100,
      ...(model === 'fixed_per_creator' ? { fixedPerCreator: Math.round(per * 100) / 100 } : {}),
      teamSize: team === 'auto' ? 'auto' : Number(team),
      ...(deadline ? { deadline } : {}),
      ...(minCredit ? { minCreditScore: Math.round(num(minCredit)) } : {}),
      ...(cover ? { coverUrl: cover.coverUrl, coverSource: cover.coverSource } : {}),
    };
    setBusy(true);
    setError(null);
    try {
      const r = await api.createAdvertiserCampaign(session.advertiserId, tok(session), body);
      if (onCreated) { onCreated(r.campaign); return; }
      setDone(r);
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
            <ButtonLink href={`/brand/campaigns/${encodeURIComponent(done.campaign.id)}`}>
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
    <form onSubmit={submit} noValidate className="mx-auto mt-8 grid max-w-[820px] gap-5">
      <div className="flex min-w-0 flex-col gap-5">
        <Card className="flex flex-col gap-4 sm:p-7">
          <h2 className="text-[18px] font-semibold tracking-[-0.02em]">The campaign</h2>
          <Input label="Brand or product" value={brandName} onChange={(e) => setBrandName(e.target.value)} placeholder="Northline Coffee" maxLength={80} hint="Who this campaign is for. Each campaign can be a different brand." />
          <Input label="Title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Your morning cup, filmed" maxLength={120} />
          <Field label="Brief for creators" hint="What to make, the hook, anything to avoid.">
            {(id) => (
              <textarea id={id} value={brief} onChange={(e) => setBrief(e.target.value)} rows={4} maxLength={1500} className={`${areaClass} resize-y`}
                placeholder="Show a slow morning routine built around our beans…" />
            )}
          </Field>
          {features.length > 0 && (
            <div className="-mt-1 flex flex-wrap items-center gap-2">
              <span className="text-[12px] text-muted">Use a hook:</span>
              {features.slice(0, 3).map((f) => (
                <button key={f.id} type="button" onClick={() => setBrief(f.campaignHook)}
                  className="rounded-full border border-border px-3 py-1 text-[12px] text-muted hover:bg-surface-2 hover:text-text">{f.title}</button>
              ))}
            </div>
          )}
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
            brand={brandName.trim() || session.name}
            category={category}
            niche={CAMPAIGN_CATEGORIES.find((c) => c.id === category)?.field ?? 'creator_media'}
          />
        </Card>

        <Card className="flex flex-col gap-5 sm:p-7">
          <h2 className="text-[18px] font-semibold tracking-[-0.02em]">Budget and rates</h2>
          <Input label="Total budget" prefix="$" inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} hint="A fixed amount for the whole campaign." />

          <fieldset>
            <legend className="text-[13px] font-medium">Rates per platform</legend>
            <p className="mt-0.5 text-[13px] text-muted">Turn on the platforms you want. Set what you pay per 1,000 views, and the least and most one creator can earn.</p>
            <div className="mt-3 overflow-hidden rounded-[14px] border border-border">
              <div className="hidden grid-cols-[minmax(0,1.2fr)_repeat(3,minmax(0,1fr))] gap-3 border-b border-border bg-surface-2/60 px-4 py-2 text-[12px] font-medium text-muted sm:grid">
                <span>Platform</span><span>Per 1K views</span><span>Min per creator</span><span>Max per creator</span>
              </div>
              {PLATFORMS.map((p) => {
                const r = rates[p.id];
                return (
                  <div key={p.id} className={cn('grid grid-cols-3 gap-3 border-b border-border px-4 py-3 last:border-b-0 sm:grid-cols-[minmax(0,1.2fr)_repeat(3,minmax(0,1fr))] sm:items-center', !r.on && 'bg-surface-2/30')}>
                    <label className="col-span-3 flex cursor-pointer items-center gap-2.5 sm:col-span-1">
                      <input type="checkbox" checked={r.on} onChange={(e) => setRate(p.id, { on: e.target.checked })} className="size-4 accent-[var(--primary)]" />
                      <span className={cn('text-[14px] font-medium', !r.on && 'text-muted')}>{p.label}</span>
                    </label>
                    <RateInput label={`${p.label} rate per 1,000 views`} short="Per 1K" value={r.rate} disabled={!r.on} onChange={(v) => setRate(p.id, { rate: v })} />
                    <RateInput label={`${p.label} minimum per creator`} short="Min" value={r.min} disabled={!r.on} onChange={(v) => setRate(p.id, { min: v })} />
                    <RateInput label={`${p.label} maximum per creator`} short="Max" value={r.max} disabled={!r.on} onChange={(v) => setRate(p.id, { max: v })} />
                  </div>
                );
              })}
            </div>
          </fieldset>

          <div className="rounded-[14px] border border-border">
            <button type="button" onClick={() => setAdvanced((v) => !v)} aria-expanded={advanced}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-[14px] font-medium">
              Advanced settings
              <ChevronDown size={16} aria-hidden className={cn('text-muted transition-transform', advanced && 'rotate-180')} />
            </button>
            {advanced && (
              <div className="flex flex-col gap-4 border-t border-border px-4 pb-4 pt-4">
                <label className="flex cursor-pointer items-start gap-2.5">
                  <input type="checkbox" checked={fixedOn} onChange={(e) => setFixedOn(e.target.checked)} className="mt-0.5 size-4 accent-[var(--primary)]" />
                  <span>
                    <span className="block text-[14px] font-medium">Pay a fixed amount per creator instead</span>
                    <span className="block text-[13px] text-muted">Each creator gets a set amount, teammates included, no matter the views.</span>
                  </span>
                </label>
                <div className="grid gap-4 sm:grid-cols-2">
                  {fixedOn && <Input label="Per creator" prefix="$" inputMode="decimal" value={fixed} onChange={(e) => setFixed(e.target.value)} />}
                  <Field label="Team size per campaign spot" hint={team === 'auto' ? 'We pick 1-5 from what is trending in the niche.' : team === '1' ? 'One creator per spot.' : 'Each teammate earns on their own terms.'}>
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
              </div>
            )}
          </div>

          {error && <InlineError>{error}</InlineError>}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" size="lg" disabled={busy || coverBusy}>
              {busy ? 'Creating…' : coverBusy ? 'Finishing the cover…' : 'Create campaign'}
            </Button>
            <span className="inline-flex items-center gap-1.5 text-[13px] text-muted"><Wallet size={14} aria-hidden />No money moves yet. Budgets are commitments.</span>
          </div>
        </Card>
      </div>

    </form>
  );
}
