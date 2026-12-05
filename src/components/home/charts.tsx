'use client';

import { compact, shortDate } from './data';

/** Tiny line of recent values, scaled to its own min and max. */
export function Sparkline({ values, width = 120, height = 32, label }: { values: number[]; width?: number; height?: number; label: string }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 3;
  const pts = values.map((v, i) => [
    pad + (i / (values.length - 1)) * (width - pad * 2),
    pad + (1 - (v - min) / span) * (height - pad * 2),
  ]);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)},${height} L${pts[0][0].toFixed(1)},${height} Z`;
  const [lx, ly] = pts[pts.length - 1];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className="overflow-visible text-accent">
      <path d={area} fill="currentColor" opacity={0.1} />
      <path d={line} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r={2.75} fill="currentColor" />
    </svg>
  );
}

export interface Bar { id: string; label: string; value: number; at: string }

/** Vertical bars, one per campaign, oldest to newest, value on top. */
export function ViewsBars({ bars }: { bars: Bar[] }) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <div>
      <ol className="flex h-[180px] items-end gap-2 sm:gap-3" aria-label="Views per campaign">
        {bars.map((b) => (
          <li key={b.id} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={`${b.label}: ${b.value.toLocaleString('en')} views`}>
            <span className="num mb-1.5 text-[12px] font-medium text-text">{compact(b.value)}</span>
            <span
              className="w-full max-w-[44px] rounded-t-[6px] bg-accent/80 transition-colors group-hover:bg-accent"
              style={{ height: Math.max(3, Math.round((b.value / max) * 150)) }}
            />
            <span className="sr-only">{`${b.label}, ${b.value} views`}</span>
          </li>
        ))}
      </ol>
      <ol aria-hidden className="mt-2 flex gap-2 border-t border-border pt-2 sm:gap-3">
        {bars.map((b) => (
          <li key={b.id} className="min-w-0 flex-1 text-center">
            <span className="block truncate text-[12px] text-muted">{b.label}</span>
            <span className="block text-[11px] text-faint">{shortDate(b.at)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
