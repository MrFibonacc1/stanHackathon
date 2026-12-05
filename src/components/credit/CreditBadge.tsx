'use client';

import Link from 'next/link';
import type { CreditScore } from '@/lib/api-client';
import { BAND_STYLE, creditHref, signed, topFactors, useCredit } from './useCredit';

/**
 * Stan credit score + band, coloured by band. Hover or focus shows the top factors.
 * Renders nothing while loading (sm) or when the person has no score / the route is not live.
 */
export function CreditBadge({ subject, credit: given, size = 'sm', viewer, link = true, className = '' }: {
  subject: string;
  /** Use an already loaded score instead of fetching. */
  credit?: CreditScore;
  size?: 'sm' | 'lg';
  /** Kept on the link so "view as" survives. */
  viewer?: string | null;
  link?: boolean;
  className?: string;
}) {
  const load = useCredit(given ? null : subject);
  const credit = given ?? (load.state === 'ready' ? load.credit : null);

  if (!credit) {
    if (size === 'lg' && load.state === 'loading') {
      return <span aria-hidden className={`inline-block h-9 w-28 animate-pulse rounded-full bg-surface-2 ${className}`} />;
    }
    return null;
  }

  const style = BAND_STYLE[credit.band] ?? BAND_STYLE.New;
  const top = topFactors(credit);
  const label = `Stan credit ${credit.score}, ${credit.band}`;
  const body = (
    <>
      <span className="num font-semibold tabular-nums">{credit.score}</span>
      <span className={size === 'lg' ? 'text-[13px]' : 'text-[11px]'}>{credit.band}</span>
    </>
  );
  const chip = `inline-flex shrink-0 items-center rounded-full font-medium leading-none whitespace-nowrap ${style.chip} ${
    size === 'lg' ? 'h-9 gap-2 px-3.5 text-[16px]' : 'h-[22px] gap-1 px-2 text-[12px]'
  }`;
  const focus = 'outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

  return (
    <span className={`group/credit relative inline-flex ${className}`}>
      {link ? (
        <Link href={creditHref(subject, viewer)} prefetch={false} className={`${chip} ${focus}`} aria-label={`${label}. Open the score breakdown`}>
          {body}
        </Link>
      ) : (
        <span className={chip} aria-label={label} role="img">{body}</span>
      )}
      {top.length > 0 && (
        <span
          role="tooltip"
          className="pointer-events-none absolute hidden left-0 top-full z-40 mt-1.5 w-[248px] max-w-[calc(100vw-48px)] rounded-[12px] border border-border bg-surface p-3 text-left shadow-[var(--shadow-md)] group-focus-within/credit:block group-hover/credit:block"
        >
          <span className="block text-[11px] font-medium uppercase tracking-[0.06em] text-faint">Stan credit · what moves it</span>
          {top.map((f) => (
            <span key={f.key} className="mt-2 flex items-start justify-between gap-3 text-[12px] leading-[16px]">
              <span className="min-w-0">
                <span className="block font-medium text-text">{f.label}</span>
                <span className="block text-muted">{f.detail}</span>
              </span>
              <span className={`num shrink-0 ${f.effect > 0 ? 'text-success' : f.effect < 0 ? 'text-danger' : 'text-muted'}`}>{signed(f.effect)}</span>
            </span>
          ))}
        </span>
      )}
    </span>
  );
}
