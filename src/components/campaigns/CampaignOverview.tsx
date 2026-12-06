'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { CalendarDays, Check, FileText, ThumbsUp, Users } from 'lucide-react';
import { api, type Campaign, type CampaignGroup, type CampaignMatch, type CampaignPlatform } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { Button, ButtonLink } from '@/components/ui';
import { announceGroup, onGroup } from './groupEvents';
import { memberToken } from './teamUtil';
import { AskIntroDialog } from '@/components/intros/AskIntroDialog';
import { firstName } from './bits';
import { cn } from '@/components/ui/cn';
import { Monogram, cardClass, pct } from './bits';
import { Cover } from './Cover';
import { money } from './discoverData';
import { PLATFORM_LABELS, PlatformIcon } from './growth';

/* ---------- small pieces ---------- */


const usd = (n: number) => `$${n.toLocaleString(undefined, { maximumFractionDigits: 2, minimumFractionDigits: n % 1 ? 2 : 0 })}`;

/* ---------- top: banner, chips, join ---------- */

function createdOn(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
}

export function CampaignTop({ campaign: c, onJoin }: { campaign: Campaign; onJoin?: () => void }) {

  return (
    <header className="mt-4">
      <Cover campaign={c} variant="header" className="rounded-[16px]">
        <div className="relative flex min-h-[170px] flex-col justify-end gap-4 p-5 sm:min-h-[200px] sm:flex-row sm:items-end sm:justify-between sm:p-7">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[14px] font-medium text-white/85">
              <span className="grid size-5 place-items-center rounded-[6px] bg-white/20 text-[11px] font-bold">{c.brand.slice(0, 1).toUpperCase()}</span>
              {c.brand}
            </div>
            <h1 className="mt-1.5 max-w-[640px] text-[26px] font-bold leading-[31px] tracking-[-0.03em] [text-wrap:balance] sm:text-[30px] sm:leading-[36px]">
              {c.title}
            </h1>
          </div>
        </div>
      </Cover>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
        <p className="flex items-center gap-2 text-[14px] text-muted">
          <CalendarDays size={16} aria-hidden />
          Created {createdOn(c.createdAt)}
        </p>
        {onJoin && c.status !== 'completed' && (
          <button
            type="button"
            onClick={onJoin}
            data-tour="join-campaign"
            className="h-11 shrink-0 rounded-full bg-accent px-6 text-[15px] font-medium text-white transition-opacity hover:opacity-90"
          >
            Join campaign
          </button>
        )}
      </div>
    </header>
  );
}

/* ---------- rates per platform ---------- */

function Cell({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="min-w-0 border-l border-border px-4 py-4 first:border-l-0 sm:px-5">
      <div className="text-[12px] leading-[16px] text-muted">{label}</div>
      <div className={cn('mt-3 truncate font-mono text-[17px] leading-[22px]', accent && 'text-accent')} title={value}>{value}</div>
    </div>
  );
}

export function PlatformRates({ campaign: c }: { campaign: Campaign }) {
  const byPlatform = new Map((c.platformRates ?? []).map((r) => [r.platform, r]));
  const platforms = c.platformRates?.length
    ? c.platformRates.map((r) => r.platform)
    : c.platforms?.length ? c.platforms : (['tiktok', 'instagram', 'youtube'] as CampaignPlatform[]);
  const fixed = c.payoutModel === 'fixed_per_creator';
  const bonus = c.introBonus.match(/\$[\d,.]+/)?.[0] ?? c.introBonus;
  const team = c.teamSize === 'auto' ? 'Auto' : !c.teamSize || c.teamSize <= 1 ? 'Solo' : `${c.teamSize} people`;

  return (
    <div className="mt-6 grid gap-3 md:grid-cols-2">
      {platforms.map((p) => {
        const r = byPlatform.get(p);
        const cells: { label: string; value: string; accent?: boolean }[] = fixed && typeof c.fixedPerCreator === 'number'
          ? [{ label: 'Per creator', value: usd(c.fixedPerCreator) }, { label: 'Intro bonus', value: bonus, accent: true }, { label: 'Team', value: team }]
          : r
            ? [
                { label: 'Per 1K views', value: `$${r.ratePer1k.toFixed(2)}` },
                { label: 'Min per creator', value: typeof r.minUsd === 'number' ? usd(r.minUsd) : '-' },
                { label: 'Max per creator', value: typeof r.maxUsd === 'number' ? usd(r.maxUsd) : '-' },
              ]
            : [
                typeof c.ratePer1k === 'number' ? { label: 'Per 1K views', value: `$${c.ratePer1k.toFixed(2)}` } : { label: 'Reward', value: c.reward },
                { label: 'Intro bonus', value: bonus, accent: true },
                { label: 'Team', value: team },
              ];
        return (
          <section key={p} className={cn(cardClass, 'overflow-hidden')}>
            <h2 className="flex items-center gap-2 border-b border-border px-5 py-3.5 text-[15px] font-medium">
              <PlatformIcon platform={p} size={16} />{PLATFORM_LABELS[p]}
            </h2>
            <div className="grid grid-cols-3">
              {cells.map((cell) => <Cell key={cell.label} {...cell} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}


/* ---------- compact money card (side column) ---------- */

/** Rates per platform, the budget and the join button, small and simple. */
export function MoneyCard({ campaign: c, onJoin }: { campaign: Campaign; onJoin?: () => void }) {
  const byPlatform = new Map((c.platformRates ?? []).map((r) => [r.platform, r]));
  const platforms = c.platformRates?.length
    ? c.platformRates.map((r) => r.platform)
    : c.platforms?.length ? c.platforms : (['tiktok', 'instagram', 'youtube'] as CampaignPlatform[]);
  const fixed = c.payoutModel === 'fixed_per_creator' && typeof c.fixedPerCreator === 'number';
  const budget = typeof c.budget === 'number' && c.budget > 0 ? c.budget : 0;
  const spent = budget ? Math.min(budget, Math.max(0, c.spent ?? 0)) : 0;
  const share = budget ? spent / budget : 0;
  return (
    <section className={cn(cardClass, 'overflow-hidden')}>
      <h2 className="border-b border-border px-4 py-3 text-[14px] font-medium">{fixed ? 'Per creator' : 'Per 1K views'}</h2>
      <ul className="flex flex-col px-4 py-2">
        {fixed ? (
          <li className="flex items-center justify-between py-1.5 text-[14px]"><span className="text-muted">Each creator</span><span className="font-mono">{usd(c.fixedPerCreator as number)}</span></li>
        ) : platforms.map((p) => {
          const r = byPlatform.get(p);
          const rate = r ? r.ratePer1k : c.ratePer1k;
          const range = r && (typeof r.minUsd === 'number' || typeof r.maxUsd === 'number')
            ? `${typeof r.minUsd === 'number' ? usd(r.minUsd) : '$0'}–${typeof r.maxUsd === 'number' ? usd(r.maxUsd) : 'no cap'}` : null;
          return (
            <li key={p} className="flex items-center gap-2 py-1.5 text-[14px]">
              <PlatformIcon platform={p} size={14} /><span className="min-w-0 flex-1 truncate">{PLATFORM_LABELS[p]}</span>
              {range && <span className="text-[12px] text-faint">{range}</span>}
              <span className="w-14 text-right font-mono">{typeof rate === 'number' ? `$${rate.toFixed(2)}` : c.reward}</span>
            </li>
          );
        })}
      </ul>
      {budget > 0 && (
        <div className="border-t border-border px-4 py-3">
          <div className="flex items-baseline justify-between text-[13px]">
            <span className="text-muted">Budget</span>
            <span className="font-mono">{usd(Math.round(spent))} <span className="text-muted">/ {usd(budget)}</span></span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} aria-label="Budget used">
            <div className="h-full rounded-full bg-success" style={{ width: `${Math.max(2, share * 100)}%` }} />
          </div>
          <p className="mt-2 text-[12px] text-muted"><span className="font-mono text-success">{money(budget - spent)}</span> left</p>
        </div>
      )}
      {onJoin && c.status !== 'completed' && (
        <div className="border-t border-border p-3">
          <button type="button" onClick={onJoin} className="h-10 w-full rounded-full bg-accent text-[14px] font-medium text-white transition-opacity hover:opacity-90">Join campaign</button>
        </div>
      )}
    </section>
  );
}

/* ---------- budget ---------- */

export function BudgetBar({ campaign: c }: { campaign: Campaign }) {
  if (typeof c.budget !== 'number' || c.budget <= 0) return null;
  const spent = Math.min(c.budget, Math.max(0, c.spent ?? 0));
  const left = c.budget - spent;
  const share = spent / c.budget;
  return (
    <section className={cn(cardClass, 'mt-3 overflow-hidden')}>
      <h2 className="flex items-center gap-2 border-b border-border px-5 py-3.5 text-[15px] font-medium">Budget</h2>
      <div className="px-5 py-5">
        <div className="font-mono text-[26px] leading-[32px] tracking-[-0.02em]">
          {usd(Math.round(spent))} <span className="text-muted">/ {usd(c.budget)}</span>
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} aria-label="Budget used">
          <div className="h-full rounded-full bg-success" style={{ width: `${Math.max(2, share * 100)}%` }} />
        </div>
      </div>
      <p className="border-t border-border px-5 py-3.5 text-[14px] text-muted">
        <span className="font-mono font-medium text-success">{money(left)}</span>{' '}
        {share < 0.9 ? 'still up for grabs, plenty of room to join.' : 'still up for grabs, join soon.'}
      </p>
    </section>
  );
}

/* ---------- reference, rules, join bar, top three ---------- */

function Panel({ icon, title, side, children }: { icon: ReactNode; title: string; side?: string; children: ReactNode }) {
  return (
    <section className={cn(cardClass, 'mt-3 overflow-hidden')}>
      <h2 className="flex items-center gap-2 border-b border-border px-5 py-3.5 text-[15px] font-medium">
        {icon}{title}
        {side && <span className="ml-auto text-[13px] font-normal text-muted">{side}</span>}
      </h2>
      <div className="px-5 py-5 text-[14px] leading-[21px]">{children}</div>
    </section>
  );
}

function rulesFor(c: Campaign): string[] {
  const out: string[] = [];
  const platforms = (c.platforms?.length ? c.platforms : (['tiktok', 'instagram', 'youtube'] as CampaignPlatform[])).map((p) => PLATFORM_LABELS[p]);
  out.push(`Post on ${platforms.join(', ')}.`);
  if (c.teamSize && c.teamSize !== 1) out.push(c.teamSize === 'auto' ? 'Make it with a team; Stan Match picks the size from what is trending.' : `Make it as a team of ${c.teamSize}.`);
  out.push('Make it with someone a mutual friend introduced to earn the intro bonus.');
  if (c.deadline) out.push(`Post before ${new Date(c.deadline).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })}.`);
  if (typeof c.minCreditScore === 'number') out.push(`Stan credit of ${c.minCreditScore} or more.`);
  return out;
}

export function CampaignDetails({ campaign: c, onJoin }: { campaign: Campaign; onJoin?: () => void }) {
  const rules = rulesFor(c);
  const files = (c.referenceUrl ? 1 : 0) + (c.referenceNotes ? 1 : 0);
  return (
    <>
      <Panel icon={<FileText size={16} aria-hidden />} title="Reference materials" side={files ? `${files} item${files === 1 ? '' : 's'}` : undefined}>
        {files === 0 ? (
          <p className="text-center text-muted">No reference shared. Follow the brief.</p>
        ) : (
          <>
            {c.referenceNotes && <p className="whitespace-pre-line">{c.referenceNotes}</p>}
            {c.referenceUrl && (
              <a href={c.referenceUrl} target="_blank" rel="noreferrer noopener" className="mt-3 inline-block break-all text-accent underline-offset-4 hover:underline">
                Reference video ↗
              </a>
            )}
            <p className="mt-3 text-[12px] text-faint">The brand&apos;s own notes. Stan Match does not watch or analyse videos.</p>
          </>
        )}
      </Panel>
      <Panel icon={<ThumbsUp size={16} aria-hidden />} title="Content requirements" side={`${rules.length} rules`}>
        <ul className="flex flex-col gap-2">
          {rules.map((r) => (
            <li key={r} className="flex gap-2.5"><Check size={16} className="mt-[3px] shrink-0 text-success" aria-hidden />{r}</li>
          ))}
        </ul>
      </Panel>
      {onJoin && c.status !== 'completed' && (
        <section className={cn(cardClass, 'mt-3 flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between')}>
          <p className="flex items-center gap-2 text-[15px]"><Users size={16} aria-hidden />Join to get your team and matches</p>
          <button type="button" onClick={onJoin} className="h-10 shrink-0 rounded-full bg-accent px-5 text-[14px] font-medium text-white transition-opacity hover:opacity-90">
            Join campaign
          </button>
        </section>
      )}
    </>
  );
}

export function TopMatches({ matches, joined, className, campaignId, viewerId }: {
  matches: CampaignMatch[]; joined?: number; className?: string; campaignId?: string; viewerId?: PersonId;
}) {
  const [group, setGroup] = useState<CampaignGroup | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  // People who can't be added straight away (not on Stan Match, or not in this campaign yet): ask the friend between you instead.
  const [introOnly, setIntroOnly] = useState<Set<string>>(new Set());
  const [asking, setAsking] = useState<CampaignMatch | null>(null);
  useEffect(() => onGroup((g) => { if (g.campaignId === campaignId) setGroup(g); }), [campaignId]);

  const invite = async (id: PersonId) => {
    if (!campaignId || !viewerId) return;
    setBusy(id); setError(null);
    try { announceGroup(await api.inviteToGroup(campaignId, { viewer: viewerId, token: memberToken(viewerId), invitee: id })); }
    catch (e) {
      const text = e instanceof Error ? e.message : 'That did not work.';
      if (/not joined|not in the web|not a member/i.test(text)) setIntroOnly((cur) => new Set(cur).add(id));
      else setError({ id, text });
    }
    finally { setBusy(null); }
  };
  const statusOf = (id: PersonId) => group?.members.find((m) => m.person.id === id)?.status;

  if (matches.length === 0) return null;
  return (
    <section className={className ?? 'mt-12'}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[22px] font-semibold leading-[28px] tracking-[-0.025em]">Top matches</h2>
        <p className="text-[14px] text-muted">
          {typeof joined === 'number' ? `${joined} creators are in. ` : ''}These are your best collaborators, one friend away.
        </p>
      </div>
      <ol className="mt-5 grid gap-3 sm:grid-cols-3">
        {matches.slice(0, 3).map((m, i) => (
          <li key={m.partner.id} className={cn(cardClass, 'flex flex-col p-4')}>
            <div className="flex items-center justify-between text-[14px] text-muted"><span>Rank</span><span className="font-mono text-text">{i + 1}</span></div>
            <div className="mt-6 flex flex-col items-center text-center">
              <Monogram name={m.partner.name} person={m.partner} size={56} />
              <div className="mt-3 truncate text-[15px] font-medium">{m.partner.name}</div>
              <div className="mt-0.5 truncate text-[13px] text-muted">via {m.mutual.name}</div>
              <div className="mt-3 font-mono text-[13px] text-accent">{pct(m.score)}% match</div>
            </div>
            {campaignId && viewerId && (() => {
              const st = statusOf(m.partner.id);
              return (
                <div className="mt-4 flex flex-col gap-1.5">
                  {st ? (
                    <span className="flex h-8 items-center justify-center gap-1.5 rounded-full bg-surface-2 text-[13px] font-medium text-muted">
                      <Check size={14} aria-hidden />{st === 'invited' ? 'Invited' : 'In your group'}
                    </span>
                  ) : m.partner.isUploader && !introOnly.has(m.partner.id) ? (
                    <Button size="sm" className="w-full" disabled={!!busy} onClick={() => invite(m.partner.id)}>
                      {busy === m.partner.id ? 'Inviting…' : 'Invite to your group'}
                    </Button>
                  ) : (
                    <Button size="sm" className="w-full" onClick={() => setAsking(m)}>Ask {firstName(m.mutual.name)} for an intro</Button>
                  )}
                  <ButtonLink size="sm" variant="ghost" className="w-full"
                    href={`/explore?viewer=${encodeURIComponent(viewerId)}&focus=${encodeURIComponent(m.partner.id)}`}>
                    How you&apos;re connected
                  </ButtonLink>
                  {m.partner.isUploader && introOnly.has(m.partner.id) && !st && (
                    <p className="text-center text-[12px] leading-[16px] text-muted">{firstName(m.partner.name)} hasn&apos;t joined this campaign yet.</p>
                  )}
                  {error?.id === m.partner.id && <p role="alert" className="text-center text-[12px] text-danger">{error.text}</p>}
                </div>
              );
            })()}
          </li>
        ))}
      </ol>
      {asking && viewerId && (
        <AskIntroDialog key={asking.partner.id} viewerId={viewerId} target={asking.partner} via={asking.mutual} onClose={() => setAsking(null)} />
      )}
    </section>
  );
}
