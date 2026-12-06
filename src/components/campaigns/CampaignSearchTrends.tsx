'use client';

import { RefreshCw, Search } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api, type CampaignTrends } from '@/lib/api-client';
import { Spinner } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { VideoCard } from '@/components/viral/VideoCard';

const DAY = 24 * 60 * 60 * 1000;

/**
 * "Trending for this campaign": the phrases we searched for this campaign and the short videos they found.
 * Brands can refresh it once a day (it uses YouTube searches, so never on a timer).
 */
export function CampaignSearchTrends({ campaignId, brand, className }: {
  campaignId: string;
  /** Brand view: shows "Refresh trends". */
  brand?: { advertiserId: string; token: string };
  className?: string;
}) {
  const [data, setData] = useState<CampaignTrends | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [platform, setPlatform] = useState<'youtube' | 'tiktok' | undefined>(undefined);
  const [counts, setCounts] = useState<CampaignTrends['platformCounts']>(undefined);
  const [refreshErr, setRefreshErr] = useState<string | null>(null);
  const polls = useRef(0);
  const [now] = useState(() => Date.now());

  const load = useCallback(async () => {
    try {
      const d = await api.campaignTrends(campaignId, platform);
      setData(d);
      if (d.platformCounts) setCounts(d.platformCounts);
      setFailed(null);
    } catch (err) {
      setFailed(err instanceof ApiError && err.status === 404 ? null : err instanceof Error ? err.message : 'Could not load trends.');
    }
  }, [campaignId, platform]);

  useEffect(() => { polls.current = 0; void Promise.resolve().then(load); }, [load]);

  // While the first search runs, check again every 10 s for up to a minute (reads only, no new searches).
  useEffect(() => {
    if (data?.status !== 'pending' || polls.current >= 6) return;
    const t = window.setTimeout(() => { polls.current += 1; void load(); }, 10_000);
    return () => window.clearTimeout(t);
  }, [data, load]);

  if (!data && !failed) return null;

  const ranAt = data?.ranAt ? new Date(data.ranAt).getTime() : 0;
  const canRefresh = !!brand && (!ranAt || now - ranAt > DAY) && data?.status !== 'pending';

  const refresh = async () => {
    if (!brand || refreshing) return;
    setRefreshing(true);
    setRefreshErr(null);
    try { setData(await api.refreshCampaignTrends(campaignId, brand.advertiserId, brand.token)); }
    catch (err) { setRefreshErr(err instanceof Error ? err.message : 'Could not refresh.'); }
    finally { setRefreshing(false); }
  };

  return (
    <section aria-labelledby={`ct-${campaignId}`} className={cn('min-w-0', className)}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id={`ct-${campaignId}`} className="text-[22px] font-semibold leading-[28px] tracking-[-0.025em]">Trending for this campaign</h2>
          <p className="mt-1 text-[14px] text-muted">Short videos found by searching for what this campaign is about.</p>
        </div>
        {brand && (
          <button type="button" onClick={refresh} disabled={!canRefresh || refreshing}
            title={canRefresh ? 'Search again (uses a few of today’s YouTube searches)' : 'You can refresh once a day'}
            className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-surface px-3.5 text-[13px] font-medium hover:bg-surface-2 disabled:opacity-50">
            {refreshing ? <Spinner size={13} /> : <RefreshCw size={14} aria-hidden />}Refresh trends
          </button>
        )}
      </div>

      {failed ? (
        <p className="mt-4 text-[14px] text-muted">{failed}</p>
      ) : data && (
        <>
          {data.queries.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-[13px] text-muted">What we searched</span>
              {data.queries.map((q) => (
                <span key={q} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-[13px]">
                  <Search size={13} aria-hidden className="text-muted" />{q}
                </span>
              ))}
            </div>
          )}

          {counts && counts.youtube > 0 && counts.tiktok > 0 && (
            <div className="mt-4 flex gap-1 border-b border-border" role="group" aria-label="Platform">
              {([[undefined, 'All', counts.youtube + counts.tiktok], ['youtube', 'YouTube', counts.youtube], ['tiktok', 'TikTok', counts.tiktok]] as const).map(([id, label, n]) => (
                <button key={label} type="button" aria-pressed={platform === id} onClick={() => setPlatform(id)}
                  className={cn('relative -mb-px flex h-9 items-center gap-1.5 px-3 text-[13px] font-medium', platform === id ? 'text-text' : 'text-muted hover:text-text')}>
                  {label} <span className="font-mono text-[12px] text-faint">{n}</span>
                  {platform === id && <span aria-hidden className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-accent" />}
                </button>
              ))}
            </div>
          )}
          <Status data={data} />
          {refreshErr && <p role="alert" className="mt-2 text-[13px] text-danger">{refreshErr}</p>}

          {data.videos.length > 0 && (
            <ul className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {data.videos.map((v) => <VideoCard key={v.id} video={v} now={now} compactCard />)}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function Status({ data }: { data: CampaignTrends }) {
  const line = (text: string, spin = false) => (
    <p className="mt-4 flex items-center gap-2 text-[14px] text-muted">{spin && <Spinner size={14} />}{text}</p>
  );
  switch (data.status) {
    case 'pending': return line('Finding trends for your campaign…', true);
    case 'not_run': return line('We’ll search these when the campaign goes live.');
    case 'skipped': return line(data.reason || 'Trend search is not set up on this server yet.');
    case 'error': return line(data.reason || 'The search did not work this time.');
    default: return data.videos.length === 0 ? line('No short videos matched these searches yet.') : null;
  }
}
