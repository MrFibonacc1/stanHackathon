'use client';

import { KeyRound, Play, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { api, type CollectorRun, type VideoPlatform, type ViralStatus } from '@/lib/api-client';
import { AppShell } from '@/components/shell';
import { Badge, Button, EmptyState, fieldClass, type BadgeTone } from '@/components/ui';
import { AlertIcon, ArrowLeftIcon } from '@/components/ui/icons';
import { cn } from '@/components/ui/cn';
import { PLATFORMS, PLATFORM_IDS, PageHeader, SampleBadge, Skeleton, cardClass, errorText, pageClass } from './bits';

const JOBS: { id: string; label: string; platform: VideoPlatform | 'all'; note: string }[] = [
  { id: 'yt:discover', label: 'Discover', platform: 'youtube', note: 'Search each niche, last 24 hours' },
  { id: 'yt:charts', label: 'Charts', platform: 'youtube', note: 'Most popular by country' },
  { id: 'tt:trends', label: 'Trends', platform: 'tiktok', note: 'Trending by country' },
  { id: 'tt:hashtags', label: 'Hashtags', platform: 'tiktok', note: 'Niche hashtags' },
  { id: 'ig:hashtags', label: 'Hashtags', platform: 'instagram', note: 'Top and recent media' },
  { id: 'recheck', label: 'Re-check', platform: 'all', note: 'Refresh stats on due videos' },
  { id: 'score', label: 'Score', platform: 'all', note: 'Recompute viral scores' },
];

/** Server and upstream errors can carry HTML (Google wraps text in <code>); show plain text only. */
const plain = (text: string) => text.replace(/<[^>]*>/g, '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

const runTone: Record<CollectorRun['status'], BadgeTone> = { ok: 'success', skipped: 'neutral', error: 'danger', running: 'accent' };
const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const fmtDate = (iso?: string) => { const t = iso ? Date.parse(iso) : NaN; return Number.isFinite(t) ? dateFmt.format(t) : '–'; };
const usd = (n: number) => `$${n.toFixed(2)}`;

function Gauge({ label, used, limit, fmt = (n: number) => n.toLocaleString('en-US'), extra }: {
  label: string; used: number; limit: number; fmt?: (n: number) => string; extra?: ReactNode;
}) {
  const ratio = limit > 0 ? Math.min(1, used / limit) : 0;
  return (
    <div className={cn(cardClass, 'min-w-0 p-5')}>
      <div className="text-[13px] text-muted">{label}</div>
      <div className="mt-1.5 font-mono text-[20px] font-semibold leading-[26px] text-text">
        {fmt(used)} <span className="text-[14px] font-normal text-faint">/ {fmt(limit)}</span>
      </div>
      <div className="relative mt-3 h-1.5 overflow-hidden rounded-full bg-surface-3" role="meter" aria-label={label}
        aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used}>
        <span className={cn('absolute inset-y-0 left-0 rounded-full', ratio >= 0.9 ? 'bg-danger' : ratio >= 0.7 ? 'bg-warning' : 'bg-text')}
          style={{ width: `${ratio * 100}%` }} />
      </div>
      {extra && <div className="mt-2 text-[12px] text-faint">{extra}</div>}
    </div>
  );
}

type JobResult = { tone: 'ok' | 'error'; text: string };

export function AdminView() {
  const [status, setStatus] = useState<{ state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; data: ViralStatus }>({ state: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  const [password, setPassword] = useState(''); // memory only, never stored
  const [busy, setBusy] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, JobResult>>({});

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const data = await api.viralStatus();
      setStatus({ state: 'ready', data });
    } catch (err) {
      setStatus((cur) => (cur.state === 'ready' ? cur : { state: 'error', message: errorText(err, 'Could not load collector status.') }));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    api.viralStatus()
      .then((data) => { if (alive) setStatus({ state: 'ready', data }); })
      .catch((err: unknown) => { if (alive) setStatus({ state: 'error', message: errorText(err, 'Could not load collector status.') }); });
    return () => { alive = false; };
  }, []);

  const runJob = async (job: string) => {
    if (!password) { setResults((r) => ({ ...r, [job]: { tone: 'error', text: 'Enter the admin password first.' } })); return; }
    setBusy(job);
    setResults((r) => { const n = { ...r }; delete n[job]; return n; });
    let result: JobResult;
    try {
      const res = await fetch(`/api/viral/jobs/${encodeURIComponent(job)}`, { method: 'POST', headers: { Authorization: `Bearer ${password}` } });
      const body = (await res.json().catch(() => ({}))) as Partial<CollectorRun> & { error?: string };
      if (res.status === 401) result = { tone: 'error', text: 'Wrong password' };
      else if (res.status === 503) result = { tone: 'error', text: 'Admin password is not set on the server' };
      else if (body.status) {
        const parts = [`${body.status === 'ok' ? 'Done' : body.status === 'skipped' ? 'Skipped' : 'Failed'}`, `${body.items ?? 0} items`];
        if (body.costUsd) parts.push(usd(body.costUsd));
        if (body.error) parts.push(plain(body.error));
        result = { tone: body.status === 'error' ? 'error' : 'ok', text: parts.join(' · ') };
      } else result = { tone: 'error', text: (body.error && plain(body.error)) || `Request failed (${res.status})` };
    } catch (err) {
      result = { tone: 'error', text: errorText(err, 'Network error') };
    }
    setResults((r) => ({ ...r, [job]: result }));
    setBusy(null);
    void refresh();
  };

  let body: ReactNode;
  if (status.state === 'loading') {
    body = (
      <div className="mt-8 grid gap-4 sm:grid-cols-3" aria-busy>
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-32 w-full rounded-[16px]" />)}
        <Skeleton className="h-64 w-full rounded-[16px] sm:col-span-3" />
      </div>
    );
  } else if (status.state === 'error') {
    body = (
      <div role="alert" className="mt-8">
        <EmptyState icon={<AlertIcon size={20} />} title="Status did not load"
          actions={<Button variant="secondary" size="sm" onClick={() => { setStatus({ state: 'loading' }); void refresh(); }}>Try again</Button>}>
          {plain(status.message)}
        </EmptyState>
      </div>
    );
  } else {
    const s = status.data;
    body = (
      <>
        <section aria-labelledby="platforms-h" className="mt-8">
          <h2 id="platforms-h" className="text-[17px] font-semibold tracking-[-0.01em]">Platforms</h2>
          <ul className="mt-3 grid gap-3 md:grid-cols-3">
            {PLATFORM_IDS.map((p) => {
              const st = s.platforms[p];
              const P = PLATFORMS[p];
              return (
                <li key={p} className={cn(cardClass, 'flex min-w-0 items-start gap-3 p-4')}>
                  <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-surface-2" style={{ color: P.color }}><P.Icon size={18} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[15px] font-medium">{P.label}</span>
                      <Badge tone={st.enabled ? 'success' : 'neutral'}>{st.enabled ? 'On' : 'Off'}</Badge>
                    </div>
                    <p className="mt-1 break-words text-[13px] leading-[18px] text-muted">{st.reason ? plain(st.reason) : (st.enabled ? 'Collecting on schedule.' : 'Not set up.')}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-labelledby="limits-h" className="mt-8">
          <h2 id="limits-h" className="text-[17px] font-semibold tracking-[-0.01em]">Limits</h2>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            <Gauge label="YouTube quota today" used={s.youtubeQuota.usedToday} limit={s.youtubeQuota.limit}
              extra={<>Searches: <span className="font-mono">{s.youtubeQuota.searchesToday} / {s.youtubeQuota.searchLimit}</span> · resets at midnight Pacific</>} />
            <Gauge label="TikTok spend this month" used={s.tiktokBudget.spentThisMonthUsd} limit={s.tiktokBudget.budgetUsd} fmt={usd}
              extra="Runs are skipped past the budget." />
            <Gauge label="Instagram hashtags this week" used={s.instagramHashtags.usedThisWeek} limit={s.instagramHashtags.limit}
              extra="Unique hashtags in the last 7 days." />
          </div>
        </section>

        <section aria-labelledby="runs-h" className="mt-8">
          <h2 id="runs-h" className="text-[17px] font-semibold tracking-[-0.01em]">Recent runs</h2>
          {s.recentRuns.length === 0 ? (
            <p className="mt-3 rounded-[12px] bg-surface-2 px-4 py-3 text-[14px] text-muted">No collector has run yet.</p>
          ) : (
            <div className={cn(cardClass, 'mt-3 overflow-x-auto [contain:paint]')}>
              <table className="w-full min-w-[640px] text-left text-[13px]">
                <thead className="border-b border-border text-[12px] text-muted">
                  <tr>
                    {['Job', 'Status', 'Started', 'Items', 'Cost', 'Quota', 'Note'].map((h) => <th key={h} scope="col" className="px-4 py-2.5 font-medium">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {s.recentRuns.map((r) => (
                    <tr key={r.id} className="border-b border-border last:border-b-0">
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-text">{r.job}</td>
                      <td className="px-4 py-2.5"><Badge tone={runTone[r.status]}>{r.status}</Badge></td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-muted">{fmtDate(r.startedAt)}</td>
                      <td className="px-4 py-2.5 font-mono">{r.items}</td>
                      <td className="px-4 py-2.5 font-mono">{r.costUsd ? usd(r.costUsd) : '–'}</td>
                      <td className="px-4 py-2.5 font-mono">{r.quotaUnits || '–'}</td>
                      <td className="max-w-[260px] px-4 py-2.5 text-muted"><span className="line-clamp-2 break-words">{plain(r.error ?? '')}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </>
    );
  }

  return (
    <AppShell active="viral" title="Trending">
      <div className={pageClass}>
        <div className="mb-6">
          <Link href="/viral" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-text">
            <ArrowLeftIcon size={14} /> Trending
          </Link>
        </div>
        <PageHeader
          eyebrow={status.state === 'ready' && status.data.sampleData ? <SampleBadge /> : undefined}
          title="Collectors"
          sub="What the trending tracker collects, how much of each limit is used, and the last runs."
          action={<Button variant="secondary" onClick={() => void refresh()} disabled={refreshing}>
            <RefreshCw size={15} strokeWidth={1.75} aria-hidden className={refreshing ? 'animate-spin' : ''} /> Refresh
          </Button>}
        />

        {body}

        <section aria-labelledby="run-h" className={cn(cardClass, '@container mt-8 p-5 sm:p-6')}>
          <h2 id="run-h" className="text-[17px] font-semibold tracking-[-0.01em]">Run a job now</h2>
          <p className="mt-1 text-[13px] leading-[19px] text-muted">The password stays in this tab only and is cleared when you leave the page.</p>
          <label htmlFor="admin-pw" className="mt-4 block text-[13px] font-medium">Admin password</label>
          <div className="relative mt-1.5 max-w-[360px]">
            <KeyRound size={15} strokeWidth={1.75} aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
            <input id="admin-pw" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)}
              className={cn(fieldClass, 'pl-10')} />
          </div>
          <ul className="mt-5 grid gap-2 @xl:grid-cols-2 @4xl:grid-cols-3">
            {JOBS.map((j) => {
              const r = results[j.id];
              const P = j.platform === 'all' ? null : PLATFORMS[j.platform];
              return (
                <li key={j.id} className="flex min-w-0 flex-col rounded-[12px] border border-border p-3.5">
                  <div className="flex items-center gap-1.5 text-[14px] font-medium leading-[19px]">
                    {P && <P.Icon size={14} style={{ color: P.color }} className="shrink-0" />}
                    <span className="min-w-0">{P ? `${P.label} ${j.label.toLowerCase()}` : j.label}</span>
                    <span className="ml-auto shrink-0 font-mono text-[11px] font-normal text-faint">{j.id}</span>
                  </div>
                  <p className="mt-1 text-[12px] leading-[17px] text-muted">{j.note}</p>
                  <div className="mt-auto pt-3">
                    <Button size="sm" variant="secondary" onClick={() => void runJob(j.id)} disabled={busy !== null}>
                      <Play size={13} strokeWidth={2} aria-hidden /> {busy === j.id ? 'Running…' : 'Run now'}
                    </Button>
                  </div>
                  {r && (
                    <p role="status" className={cn('mt-2 break-words text-[12px] font-medium leading-[17px]', r.tone === 'error' ? 'text-danger' : 'text-success')}>
                      {plain(r.text)}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </AppShell>
  );
}
