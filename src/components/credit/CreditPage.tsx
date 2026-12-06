'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, type CreditFactor, type CreditScore } from '@/lib/api-client';
import { AppShell } from '@/components/shell';
import { Button, ButtonLink, EmptyState } from '@/components/ui';
import { AlertIcon, ArrowLeftIcon } from '@/components/ui/icons';
import { Monogram, PageHeader, Skeleton, cardClass, fieldClass, pageClass } from '@/components/campaigns/bits';
import { useViewer } from '@/components/campaigns/useViewer';
import { FeedbackCard } from './FeedbackCard';
import { BAND_STYLE, CREDIT_MAX, CREDIT_MIN, CREDIT_START, signed, useCredit } from './useCredit';

/* ---------- dial ---------- */

function CreditDial({ credit }: { credit: CreditScore }) {
  const style = BAND_STYLE[credit.band] ?? BAND_STYLE.New;
  const r = 80;
  const len = Math.PI * r;
  const share = Math.max(0, Math.min(1, (credit.score - CREDIT_MIN) / (CREDIT_MAX - CREDIT_MIN)));
  const startShare = (CREDIT_START - CREDIT_MIN) / (CREDIT_MAX - CREDIT_MIN);
  // Tick for the 600 start, on the arc.
  const a = Math.PI * (1 - startShare);
  const tx = 100 + Math.cos(a) * r;
  const ty = 100 - Math.sin(a) * r;
  return (
    <div className="mx-auto w-full max-w-[280px]">
      <div className="relative">
      <svg viewBox="0 0 200 112" className="w-full" role="meter" aria-label={`Stan credit ${credit.score} out of ${CREDIT_MAX}, ${credit.band}`}
        aria-valuemin={CREDIT_MIN} aria-valuemax={CREDIT_MAX} aria-valuenow={credit.score}>
        <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="var(--surface-3)" strokeWidth={14} strokeLinecap="round" />
        <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke={style.stroke} strokeWidth={14} strokeLinecap="round"
          strokeDasharray={`${len * share} ${len}`} />
        <circle cx={tx} cy={ty} r={3} fill="var(--surface)" stroke="var(--border-strong)" strokeWidth={1.5} />
      </svg>
      <div className="absolute inset-x-0 bottom-[-8px] flex flex-col items-center">
        <span className="num text-[44px] font-bold leading-[44px] tracking-[-0.03em]">{credit.score}</span>
        <span className={`mt-1 inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-medium ${style.chip}`}>{credit.band}</span>
      </div>
      </div>
      <div className="mt-4 flex justify-between font-mono text-[11px] text-faint">
        <span>{CREDIT_MIN}</span><span>start {CREDIT_START}</span><span>{CREDIT_MAX}</span>
      </div>
    </div>
  );
}

/* ---------- factors ---------- */

function FactorRow({ f, max }: { f: CreditFactor; max: number }) {
  const w = max > 0 ? (Math.abs(f.effect) / max) * 50 : 0;
  const pos = f.effect >= 0;
  return (
    <li className="grid gap-2 border-t border-border py-3.5 first:border-t-0 @md:grid-cols-[minmax(0,1fr)_180px] @md:items-center @md:gap-6">
      <div className="min-w-0">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[15px] font-medium leading-[20px]">{f.label}</span>
          <span className={`num shrink-0 text-[14px] @md:hidden ${pos ? (f.effect > 0 ? 'text-success' : 'text-muted') : 'text-danger'}`}>{signed(f.effect)}</span>
        </div>
        <p className="mt-0.5 text-[13px] leading-[18px] text-muted">{f.detail}</p>
      </div>
      <div className="flex items-center gap-3">
        <div className="relative h-2 flex-1 rounded-full bg-surface-2" aria-hidden>
          <span className="absolute inset-y-[-3px] left-1/2 w-px bg-border-strong" />
          <span
            className={`absolute inset-y-0 rounded-full ${pos ? 'bg-success' : 'bg-danger'}`}
            style={pos ? { left: '50%', width: `${w}%` } : { right: '50%', width: `${w}%` }}
          />
        </div>
        <span className={`num hidden w-12 shrink-0 text-right text-[14px] @md:inline ${pos ? (f.effect > 0 ? 'text-success' : 'text-muted') : 'text-danger'}`}>{signed(f.effect)}</span>
      </div>
    </li>
  );
}

/* ---------- history ---------- */

function fmtDate(iso: string) {
  // A bare YYYY-MM-DD is a calendar day: read it as local time, not UTC midnight.
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00` : iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function History({ history }: { history: CreditScore['history'] }) {
  const pts = [...history].sort((a, b) => a.at.localeCompare(b.at));
  if (pts.length === 0) {
    return <p className="text-[14px] leading-[20px] text-muted">No changes yet. The score moves after a campaign is completed and rated.</p>;
  }
  const scores = pts.map((p) => p.score);
  const lo = Math.min(...scores, CREDIT_START) - 10;
  const hi = Math.max(...scores, CREDIT_START) + 10;
  const W = 320, H = 90;
  const x = (i: number) => (pts.length === 1 ? W / 2 : (i / (pts.length - 1)) * (W - 12) + 6);
  const y = (s: number) => H - 6 - ((s - lo) / (hi - lo)) * (H - 12);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.score).toFixed(1)}`).join(' ');
  const rows = [...pts].reverse().slice(0, 8);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[90px] w-full" preserveAspectRatio="none" role="img"
        aria-label={`Score went from ${scores[0]} to ${scores[scores.length - 1]} over ${pts.length} updates`}>
        <line x1={0} x2={W} y1={y(CREDIT_START)} y2={y(CREDIT_START)} stroke="var(--border-strong)" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
        <path d={d} fill="none" stroke="var(--text)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <ol className="mt-3 flex flex-col">
        {rows.map((p, i) => {
          const prev = pts[pts.length - 2 - i];
          const delta = prev ? p.score - prev.score : 0;
          return (
            <li key={`${p.at}-${i}`} className="flex items-center justify-between gap-3 border-t border-border py-2.5 text-[14px] first:border-t-0">
              <span className="text-muted">{fmtDate(p.at)}</span>
              <span className="flex items-center gap-3">
                {prev && <span className={`num text-[13px] ${delta > 0 ? 'text-success' : delta < 0 ? 'text-danger' : 'text-faint'}`}>{signed(delta)}</span>}
                <span className="num w-10 text-right font-medium">{p.score}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ---------- how to improve ---------- */

const TIPS: Record<CreditFactor['key'], string> = {
  campaigns: 'Finish more campaigns. Each one counts, the first few count most.',
  performance: 'Post on time and aim for the views the brief expects. Delivered views versus the typical result move this.',
  reliability: 'Only join teams you can deliver for. Accepted versus completed, and on-time delivery, both count.',
  ratings: 'Be a good teammate. Teammates and brands rate you 1 to 5 after each campaign; no single rating can swing it far.',
  network: 'Invite friends who join and make intros through your web.',
  tenure: 'This adds a little on its own as the months pass.',
  payments: 'For brands: record outcomes and keep commitments on time.',
  feedback: 'Leave a review after each campaign. Reviews are optional and anonymous, and each one adds a little.',
  vouches: 'Ask people who know you well to vouch for you. A friend who approves an intro for you can vouch at the same time.',
};

// A brand's score has its own factors: the creator tips (post on time, be a good teammate) do not apply.
const BRAND_TIPS: Partial<Record<CreditFactor['key'], string>> = {
  campaigns: 'Fund campaigns and record the outcome once the videos are live.',
  ratings: 'Creators rate the brand 1 to 5 after each campaign; clear briefs and fair terms help.',
};

function Improve({ credit }: { credit: CreditScore }) {
  const byKey = new Map(credit.factors.map((f) => [f.key, f]));
  const brand = credit.kind === 'advertiser';
  const tips = brand ? { ...TIPS, ...BRAND_TIPS } : TIPS;
  const keys = (Object.keys(TIPS) as CreditFactor['key'][])
    // Only the factors this score actually has (a brand has no performance or reliability factor).
    .filter((k) => (byKey.size ? byKey.has(k) : brand ? k !== 'network' : k !== 'payments'))
    .sort((a, b) => (byKey.get(a)?.effect ?? 0) - (byKey.get(b)?.effect ?? 0))
    .slice(0, 4);
  return (
    <ul className="flex flex-col gap-3">
      {keys.map((k) => (
        <li key={k} className="flex gap-3 text-[14px] leading-[20px]">
          <span aria-hidden className="mt-[7px] size-1.5 shrink-0 rounded-full bg-accent" />
          <span><span className="font-medium">{byKey.get(k)?.label ?? k[0].toUpperCase() + k.slice(1)}.</span> <span className="text-muted">{tips[k]}</span></span>
        </li>
      ))}
    </ul>
  );
}

/* ---------- page ---------- */

export function CreditPage() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const viewer = useViewer();
  const person = sp.get('person')?.trim() || null;
  const subject = person ?? (viewer.status === 'ready' ? viewer.viewerId : null);
  const load = useCredit(subject);
  const isYou = !!subject && subject === viewer.viewerId;
  const isBrand = !!subject?.startsWith('adv:');
  // Brands are not in the uploader list: look their name up once.
  const [brandName, setBrandName] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    if (!isBrand || !subject) return;
    let alive = true;
    api.advertisers()
      .then((list) => { const a = list.find((x) => x.id === subject); if (alive && a) setBrandName({ id: subject, name: a.name }); })
      .catch(() => { /* keep the generic label */ });
    return () => { alive = false; };
  }, [isBrand, subject]);
  const name = viewer.uploaders.find((u) => u.id === subject)?.name
    ?? (isBrand ? (brandName?.id === subject ? brandName.name : 'This brand') : subject ?? '');

  const pick = (id: string) => {
    const next = new URLSearchParams(sp.toString());
    if (id === viewer.viewerId) next.delete('person'); else next.set('person', id);
    router.replace(`${pathname}${next.toString() ? `?${next}` : ''}`, { scroll: false });
  };

  const waiting = !subject && (viewer.status === 'loading');
  const credit = load.state === 'ready' ? load.credit : null;

  return (
    <AppShell title="Stan credit">
      <div className={pageClass}>
        <Link href={viewer.withViewer('/campaigns')} className="-ml-2 inline-flex h-9 items-center gap-1.5 rounded-full px-2 text-[13px] text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-text">
          <ArrowLeftIcon /> Campaigns
        </Link>
        <div className="mt-4">
          <PageHeader
            title="Stan credit"
            sub="A score from 300 to 850 built from campaigns you finish, how they perform, how reliable you are and how teammates rate you. Everyone starts at 600, and every factor is shown."
            action={viewer.uploaders.length > 1 ? (
              <label className="flex min-w-0 flex-col gap-1 text-[12px] font-medium text-muted">
                See a member
                <select className={`${fieldClass} h-10 w-[220px] max-w-full py-0 text-[14px]`} value={subject ?? ''} onChange={(e) => pick(e.target.value)}>
                  {subject && !viewer.uploaders.some((u) => u.id === subject) && <option value={subject}>{name}</option>}
                  {viewer.uploaders.map((u) => <option key={u.id} value={u.id}>{u.name}{u.id === viewer.viewerId ? ' (you)' : ''}</option>)}
                </select>
              </label>
            ) : undefined}
          />
        </div>

        {viewer.status === 'error' && !person ? (
          <ErrorBox message={viewer.error ?? 'Could not load the web.'} onRetry={viewer.retry} />
        ) : viewer.status === 'empty' && !person ? (
          <div className="mt-8"><EmptyState title="No one is on Stan Campaigns yet" actions={<ButtonLink href="/upload" size="sm">Add your data</ButtonLink>}>Add your data to get a Stan credit score.</EmptyState></div>
        ) : waiting || load.state === 'loading' ? (
          <div aria-busy aria-label="Loading credit score" className="mt-8 grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
            <Skeleton className="h-72 w-full !rounded-[16px]" />
            <Skeleton className="h-72 w-full !rounded-[16px]" />
          </div>
        ) : load.state === 'error' ? (
          <ErrorBox message={load.message} onRetry={load.reload} />
        ) : load.state === 'missing' || !credit ? (
          <div className="mt-8">
            <EmptyState title="No credit score to show yet" actions={<Button variant="secondary" size="sm" onClick={load.reload}>Check again</Button>}>
              Credit scores are being switched on. When they are live, {isYou ? 'you start' : 'everyone starts'} at a neutral 600, so having no history never counts against anyone.
            </EmptyState>
          </div>
        ) : (
          <div className="mt-8 grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
            <section className={`${cardClass} p-5 sm:p-6`} aria-label="Score">
              <div className="mb-5 flex items-center gap-3">
                <Monogram name={name || '?'} size={36} tone={isYou ? 'you' : 'soft'} />
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-semibold">{isYou ? `${name} (you)` : name}</div>
                  <div className="text-[12px] text-muted">{credit.kind === 'advertiser' ? 'Brand' : 'Creator'} · updated {fmtDate(credit.updatedAt)}</div>
                </div>
              </div>
              <CreditDial credit={credit} />
              <p className="mt-5 text-[13px] leading-[19px] text-muted">
                Scores move gradually and recent campaigns count more. Brands can ask for a minimum score to join a team, but a score never hides a campaign from you.
              </p>
            </section>

            <div className="flex min-w-0 flex-col gap-6">
              <section className={`${cardClass} p-5 sm:p-6`} aria-labelledby="factors-title">
                <h2 id="factors-title" className="text-[20px] font-semibold tracking-[-0.02em]">What makes up the score</h2>
                <p className="mt-1 text-[13px] text-muted">Points each factor adds to or takes from the 600 start.</p>
                {credit.factors.length === 0 ? (
                  <p className="mt-4 text-[14px] text-muted">No factors yet: this is the 600 start.</p>
                ) : (
                  <ul className="@container mt-3">
                    {credit.factors.map((f) => <FactorRow key={f.key} f={f} max={Math.max(1, ...credit.factors.map((x) => Math.abs(x.effect)))} />)}
                  </ul>
                )}
              </section>

              {isYou && credit.kind !== 'advertiser' && viewer.viewerId && <FeedbackCard viewerId={viewer.viewerId} />}

              <div className="grid min-w-0 gap-6 md:grid-cols-2">
                <section className={`${cardClass} min-w-0 p-5 sm:p-6`} aria-labelledby="history-title">
                  <h2 id="history-title" className="mb-3 text-[17px] font-semibold tracking-[-0.01em]">History</h2>
                  <History history={credit.history} />
                </section>
                <section className={`${cardClass} min-w-0 p-5 sm:p-6`} aria-labelledby="improve-title">
                  <h2 id="improve-title" className="mb-3 text-[17px] font-semibold tracking-[-0.01em]">{isYou ? 'How to raise yours' : 'How it goes up'}</h2>
                  <Improve credit={credit} />
                  {credit.kind !== 'advertiser' && <ButtonLink href={viewer.withViewer('/campaigns')} variant="secondary" size="sm" className="mt-5">Find a campaign</ButtonLink>}
                </section>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

function ErrorBox({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="mt-8">
      <EmptyState icon={<AlertIcon size={20} />} title="The credit score did not load" actions={<Button variant="secondary" size="sm" onClick={onRetry}>Try again</Button>}>
        {message}
      </EmptyState>
    </div>
  );
}
