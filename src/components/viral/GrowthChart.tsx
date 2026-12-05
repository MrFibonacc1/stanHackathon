'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { VideoSnapshot } from '@/lib/api-client';
import { compact } from './bits';

const H = 220;
const PAD = { top: 16, right: 16, bottom: 28, left: 48 };

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const mag = 10 ** Math.floor(Math.log10(v));
  const n = v / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
}

const timeFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric' });

/** Hand-made SVG line chart of one metric over time; colours come from theme tokens. */
export function GrowthChart({ snapshots, metric }: { snapshots: VideoSnapshot[]; metric: 'views' | 'likes' }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const gid = useId().replace(/:/g, '');

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pts = snapshots
    .map((s) => ({ t: Date.parse(s.capturedAt), v: s[metric] }))
    .filter((p): p is { t: number; v: number } => Number.isFinite(p.t) && typeof p.v === 'number')
    .sort((a, b) => a.t - b.t);

  if (pts.length < 2) {
    return (
      <div className="grid h-[140px] place-items-center rounded-[12px] bg-surface-2 px-4 text-center text-[14px] text-muted">
        {pts.length === 1 ? `Checked once so far (${compact(pts[0].v)} ${metric}). The line appears after the next check.` : `No ${metric} recorded yet.`}
      </div>
    );
  }

  const t0 = pts[0].t, t1 = pts[pts.length - 1].t;
  const max = niceMax(Math.max(...pts.map((p) => p.v)));
  const iw = Math.max(1, w - PAD.left - PAD.right), ih = H - PAD.top - PAD.bottom;
  const x = (t: number) => PAD.left + (t1 === t0 ? iw / 2 : ((t - t0) / (t1 - t0)) * iw);
  const y = (v: number) => PAD.top + ih - (v / max) * ih;
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const area = `${line} L${x(t1).toFixed(1)},${PAD.top + ih} L${x(t0).toFixed(1)},${PAD.top + ih} Z`;
  const ticks = [0, 0.5, 1].map((f) => f * max);
  const h = hover !== null ? pts[hover] : null;

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    let best = 0;
    for (let i = 1; i < pts.length; i++) if (Math.abs(x(pts[i].t) - px) < Math.abs(x(pts[best].t) - px)) best = i;
    setHover(best);
  };

  return (
    <div ref={box} className="relative w-full">
      <p className="sr-only">
        {metric} went from {pts[0].v.toLocaleString('en-US')} to {pts[pts.length - 1].v.toLocaleString('en-US')} across {pts.length} checks.
      </p>
      {w > 0 && (
        <svg width={w} height={H} role="img" aria-hidden className="block touch-pan-y" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
          <defs>
            <linearGradient id={`g${gid}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.18" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={w - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeDasharray={v === 0 ? undefined : '3 4'} />
              <text x={PAD.left - 8} y={y(v)} dy="0.32em" textAnchor="end" fill="var(--faint)" fontSize="11" fontFamily="var(--font-mono, monospace)">{compact(v)}</text>
            </g>
          ))}
          <text x={PAD.left} y={H - 8} fill="var(--faint)" fontSize="11">{timeFmt.format(t0)}</text>
          <text x={w - PAD.right} y={H - 8} textAnchor="end" fill="var(--faint)" fontSize="11">{timeFmt.format(t1)}</text>
          <path d={area} fill={`url(#g${gid})`} />
          <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {pts.map((p, i) => (
            <circle key={p.t} cx={x(p.t)} cy={y(p.v)} r={hover === i ? 4.5 : 2.75} fill="var(--surface)" stroke="var(--accent)" strokeWidth="2" />
          ))}
          {h && <line x1={x(h.t)} x2={x(h.t)} y1={PAD.top} y2={PAD.top + ih} stroke="var(--border-strong)" />}
        </svg>
      )}
      {h && (
        <div
          className="pointer-events-none absolute top-0 -translate-x-1/2 whitespace-nowrap rounded-[8px] border border-border bg-surface px-2.5 py-1.5 text-[12px] leading-[16px] shadow-[var(--shadow-md)]"
          style={{ left: Math.min(Math.max(x(h.t), 70), w - 70) }}
        >
          <div className="font-mono font-medium text-text">{h.v.toLocaleString('en-US')} {metric}</div>
          <div className="text-faint">{timeFmt.format(h.t)}</div>
        </div>
      )}
      {w === 0 && <div style={{ height: H }} />}
    </div>
  );
}
