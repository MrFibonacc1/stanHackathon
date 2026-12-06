'use client';

import { Film, Trophy } from 'lucide-react';
import type { EditTemplateStats } from '@/lib/api-client';
import { cn } from '@/components/ui/cn';

const compact = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M` : n >= 1_000 ? `${Math.round(n / 1_000)}K` : `${Math.round(n)}`);

/** YouTube thumbnail for a ViralVideo id like "youtube:abc123def45" (null for other platforms). */
function thumbFor(videoId: string): string | null {
  const m = videoId.match(/^youtube:([\w-]{6,})$/);
  return m ? `https://i.ytimg.com/vi/${m[1]}/mqdefault.jpg` : null;
}

function Chip({ children }: { children: React.ReactNode }) {
  return <span className="inline-flex h-6 items-center rounded-full bg-surface-2 px-2.5 text-[11.5px] text-muted">{children}</span>;
}

/**
 * Editing templates ranked by how their videos did ("this template got these views"), best first.
 * One row per template: label, numbers, a bar against the top template, style chips and example videos.
 */
export function EditTemplateList({ templates, limit = 5, className }: { templates: EditTemplateStats[]; limit?: number; className?: string }) {
  if (templates.length === 0) {
    return <p className={cn('text-[14px] text-muted', className)}>Analyse a few videos to see which edit wins.</p>;
  }
  const top = Math.max(...templates.map((t) => t.avgViews), 1);
  return (
    <ol className={cn('flex flex-col gap-3', className)}>
      {templates.slice(0, limit).map((t, i) => {
        const s = t.style;
        return (
          <li key={t.id} className={cn('rounded-[14px] border p-4', i === 0 ? 'border-accent/50 bg-accent/5' : 'border-border')}>
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">
                  <span className="font-mono text-[13px] text-faint">{i + 1}</span>{t.label}
                  {i === 0 && <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-white"><Trophy size={11} aria-hidden />Best performing</span>}
                </p>
                {t.patterns.length > 0 && <p className="mt-0.5 text-[12.5px] text-muted">{t.patterns.slice(0, 3).join(' · ')}</p>}
              </div>
              <p className="shrink-0 text-[12.5px] text-muted">
                <span className="font-mono">{t.videos}</span> {t.videos === 1 ? 'video' : 'videos'} · avg <span className="font-mono text-text">{compact(t.avgViews)}</span> views · <span className="font-mono">{compact(t.avgViewsPerDay)}</span>/day
              </p>
            </div>
            <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
              <div className={cn('h-full rounded-full', i === 0 ? 'bg-accent' : 'bg-text/50')} style={{ width: `${Math.max(4, (t.avgViews / top) * 100)}%` }} />
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {s.layout && <Chip>{s.layout.charAt(0).toUpperCase() + s.layout.slice(1)}</Chip>}
              {s.captions && <Chip>Captions: {s.captions}</Chip>}
              {s.sound && <Chip>Sound: {s.sound}</Chip>}
              {typeof s.avgCutsPerMinute === 'number' && <Chip>{Math.round(s.avgCutsPerMinute)} cuts/min</Chip>}
              {typeof s.zooms === 'number' && s.zooms > 0 && <Chip>Zooms</Chip>}
              {typeof s.loops === 'number' && s.loops > 0 && <Chip>Loops</Chip>}
            </div>
            {t.notes[0] && <p className="mt-2.5 text-[13px] leading-[19px] text-text">{t.notes[0]}</p>}
            {t.examples.length > 0 && (
              <ul className="mt-3 flex gap-2 overflow-x-auto pb-1">
                {t.examples.slice(0, 4).map((v) => {
                  const img = thumbFor(v.videoId);
                  return (
                    <li key={v.videoId} className="w-[132px] shrink-0">
                      <a href={v.url} target="_blank" rel="noreferrer noopener" className="group block" title={v.title}>
                        <span className="relative block aspect-video overflow-hidden rounded-[8px] bg-surface-2">
                          {img
                            // eslint-disable-next-line @next/next/no-img-element
                            ? <img src={img} alt="" loading="lazy" className="size-full object-cover transition-transform group-hover:scale-[1.03]" />
                            : <Film size={16} aria-hidden className="absolute inset-0 m-auto text-faint" />}
                          <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 font-mono text-[10.5px] text-white">{compact(v.views)}</span>
                        </span>
                        <span className="mt-1 line-clamp-2 text-[11.5px] leading-[15px] text-muted group-hover:text-text">{v.title}</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        );
      })}
    </ol>
  );
}
