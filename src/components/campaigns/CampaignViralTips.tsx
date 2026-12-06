'use client';

import { Check, Lightbulb, Sparkles, Zap } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ApiError, api, type CampaignViralTips as Tips } from '@/lib/api-client';
import { cn } from '@/components/ui/cn';
import { useShellKind, videoPath } from '@/components/shell/ShellKind';
import { EditTemplateList } from '@/components/viral/EditTemplates';

/** "Viral tips for this campaign": hooks, triggers and takeaways distilled from analysed trending videos. */
export function CampaignViralTips({ campaignId, className }: { campaignId: string; className?: string }) {
  const shellKind = useShellKind();
  const [data, setData] = useState<Tips | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let alive = true;
    api.campaignViralTips(campaignId)
      .then((d) => { if (alive) setData(d); })
      .catch((err: unknown) => {
        if (!alive) return;
        if (err instanceof ApiError && err.status === 503) {
          setData({ campaignId, analysed: 0, pending: 0, hooks: [], triggers: [], takeaways: [], analyses: [], status: 'not_set_up' });
        } else setHidden(true);
      });
    return () => { alive = false; };
  }, [campaignId]);

  if (hidden || !data) return null;

  const line = (text: string) => <p className="mt-3 text-[14px] text-muted">{text}</p>;
  const hasContent = data.hooks.length > 0 || data.triggers.length > 0 || data.takeaways.length > 0;

  return (
    <section aria-labelledby={`cvt-${campaignId}`} className={cn('min-w-0 rounded-lg border border-border bg-surface p-5 shadow-sm sm:p-6', className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={`cvt-${campaignId}`} className="text-[17px] font-semibold tracking-[-0.01em]">Viral tips for this campaign</h2>
          <p className="mt-1 inline-flex items-center gap-1.5 text-[12px] font-medium text-accent">
            <Sparkles size={13} aria-hidden /> AI analysis by Stan
          </p>
        </div>
        {data.analysed > 0 && (
          <span className="text-[12px] text-muted">
            From <span className="font-mono">{data.analysed}</span> analysed {data.analysed === 1 ? 'video' : 'videos'}
          </span>
        )}
      </div>

      {data.status === 'not_set_up' && line('Video analysis isn’t switched on yet.')}
      {data.status === 'none' && line('No analysed videos yet for this campaign’s trends.')}
      {(data.status === 'ready' || data.status === 'partial') && !hasContent && line('No tips yet.')}

      {(data.status === 'ready' || data.status === 'partial') && hasContent && (
        <div className="mt-5 grid gap-6 lg:grid-cols-3">
          {data.hooks.length > 0 && (
            <div className="min-w-0 lg:col-span-2">
              <h3 className="flex items-center gap-2 text-[14px] font-semibold"><Zap size={15} aria-hidden className="text-accent" /> Hooks that work</h3>
              <ul className="mt-3 flex flex-col gap-3">
                {data.hooks.slice(0, 4).map((h, i) => (
                  <li key={`${h.videoId}-${i}`} className="rounded-[12px] bg-surface-2 px-4 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[13px] font-medium text-text">{h.technique}</span>
                      <Link href={videoPath(shellKind, h.videoId)} className="shrink-0 text-[12px] text-muted hover:text-text hover:underline">See video</Link>
                    </div>
                    {h.example && <blockquote className="mt-1.5 border-l-2 border-text pl-2.5 text-[14px] leading-[21px] text-text">“{h.example}”</blockquote>}
                    {h.delivery && <p className="mt-1.5 text-[12px] leading-[17px] text-muted">{h.delivery}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex min-w-0 flex-col gap-6">
            {data.triggers.length > 0 && (
              <div>
                <h3 className="text-[14px] font-semibold">What triggers shares</h3>
                <ul className="mt-3 flex flex-col gap-2">
                  {data.triggers.slice(0, 6).map((t) => (
                    <li key={t.trigger} className="text-[13px] leading-[19px]" title={t.examples.join('\n')}>
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-text">{t.trigger}</span>
                        <span className="shrink-0 font-mono text-[12px] text-muted">×{t.count}</span>
                      </div>
                      {t.examples[0] && <p className="mt-0.5 line-clamp-2 text-[12px] text-muted">{t.examples[0]}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {data.takeaways.length > 0 && (
              <div>
                <h3 className="flex items-center gap-2 text-[14px] font-semibold"><Lightbulb size={15} aria-hidden className="text-warning" /> Use this in your video</h3>
                <ul className="mt-3 flex flex-col gap-2">
                  {data.takeaways.slice(0, 5).map((t, i) => (
                    <li key={i} className="flex gap-2 text-[13px] leading-[19px] text-text">
                      <Check size={14} aria-hidden className="mt-[2px] shrink-0 text-success" />{t}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {(data.status === 'ready' || data.status === 'partial') && (
        <div className="mt-6 border-t border-border pt-5">
          <h3 className="text-[14px] font-semibold">Winning edit templates</h3>
          <p className="mt-0.5 text-[12.5px] text-muted">How the analysed videos are edited, ranked by average views.</p>
          <EditTemplateList templates={data.templates ?? []} className="mt-3" />
        </div>
      )}

      {data.status === 'partial' && <p className="mt-4 text-[13px] text-faint">More tips coming as videos get analysed.</p>}
    </section>
  );
}
