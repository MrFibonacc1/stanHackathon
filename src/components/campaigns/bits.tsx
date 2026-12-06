'use client';

import { useEffect, useRef, useState, type ReactNode, type SVGProps } from 'react';
import { PersonFace, type FacePerson } from '@/components/ui/PersonFace';
import { Badge, Button } from '@/components/ui';
import { CheckIcon } from '@/components/ui/icons';
import { FIELD_LABELS } from '@/lib/taxonomy';
import type { FieldId, PathResult } from '@/lib/types';

export const pct = (score: number) => Math.round(Math.max(0, Math.min(1, score)) * 100);
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
export function roleLine(p: { position?: string; company?: string }): string | null {
  if (p.position && p.company) return `${p.position} at ${p.company}`;
  return p.position || p.company || null;
}
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return ((parts[0][0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] ?? '' : '')).toUpperCase();
}

/** Card surface used across campaigns and matches. */
export const cardClass = 'rounded-lg border border-border bg-surface shadow-sm';

/* ---------- icons (1.75 stroke, same geometry family as the shared set) ---------- */

type IconProps = SVGProps<SVGSVGElement> & { size?: number };
function Svg({ size = 16, children, ...rest }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden {...rest}>
      {children}
    </svg>
  );
}
export const PlusIcon = (p: IconProps) => <Svg {...p}><path d="M12 5v14M5 12h14" /></Svg>;
export const UsersIcon = (p: IconProps) => (
  <Svg {...p}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.8c1.6.8 2.7 2.6 3 5.2" /></Svg>
);
export const SparkIcon = (p: IconProps) => (
  <Svg {...p}><path d="M12 3.5 13.9 10l6.6 2-6.6 2L12 20.5 10.1 14l-6.6-2 6.6-2L12 3.5Z" /></Svg>
);
export const MegaphoneIcon = (p: IconProps) => (
  <Svg {...p}><path d="M3.5 10v4a1 1 0 0 0 1 1H7l7 4.5v-15L7 9H4.5a1 1 0 0 0-1 1Z" /><path d="M18 9a4 4 0 0 1 0 6M8 15l1.2 4.5" /></Svg>
);
export const ScriptIcon = (p: IconProps) => (
  <Svg {...p}><rect x="5" y="3.5" width="14" height="17" rx="2.5" /><path d="M9 8.5h6M9 12h6M9 15.5h3.5" /></Svg>
);
export const WebIcon = (p: IconProps) => (
  <Svg {...p}><circle cx="6" cy="7" r="2.25" /><circle cx="18" cy="6" r="2.25" /><circle cx="12" cy="18" r="2.25" /><path d="M8.1 7.9 10.6 16M16.6 7.8 13.2 16M8.2 6.8l7.6-.6" /></Svg>
);

/* ---------- small pieces ---------- */

/** Round initials avatar. `tone` picks the fill: accent for "you", solid for a friend, soft for everyone else. */
export function Monogram({ name, size = 40, tone = 'soft', className = '', person, plain }: {
  name: string; size?: number; tone?: 'you' | 'solid' | 'soft' | 'square'; className?: string;
  /** When given, shows their monster or personal animal instead of initials. */
  person?: FacePerson;
  /** No "you" ring (when something else already rings the picture). */
  plain?: boolean;
}) {
  if (person && tone !== 'square') return <PersonFace person={person} size={size} you={tone === 'you' && !plain} className={className} />;
  const tones = {
    you: 'bg-accent text-primary-ink',
    solid: 'bg-primary text-primary-ink',
    soft: 'bg-surface text-text ring-1 ring-inset ring-border-strong',
    square: 'bg-surface-2 text-text ring-1 ring-inset ring-border',
  } as const;
  return (
    <span
      aria-hidden
      className={`grid shrink-0 select-none place-items-center font-semibold tracking-[-0.01em] ${tone === 'square' ? 'rounded-[12px]' : 'rounded-full'} ${tones[tone]} ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.36)) }}
    >
      {initials(name)}
    </span>
  );
}

export function Pill({ children, className = '', title }: { children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-2.5 text-[12px] leading-none text-text ${className}`}>
      {children}
    </span>
  );
}

export function NicheChip({ niche }: { niche: FieldId }) {
  return (
    <Badge dot="var(--l-field)" className="shrink-0">{FIELD_LABELS[niche] ?? niche}</Badge>
  );
}

/** Thin 0..100 meter with its number. */
export function Meter({ value, label, wide = false }: { value: number; label: string; wide?: boolean }) {
  const v = pct(value);
  return (
    <div className="flex items-center gap-2.5" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={v}>
      <span className={`relative h-1 overflow-hidden rounded-full bg-surface-3 ${wide ? 'w-24' : 'w-14'}`}>
        <span className="absolute inset-y-0 left-0 rounded-full bg-text" style={{ width: `${v}%` }} />
      </span>
      <span className="font-mono text-[13px] leading-none tabular-nums text-text">{v}</span>
    </div>
  );
}

export function SmallLabel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`text-[12px] font-medium leading-[16px] text-muted ${className}`}>{children}</div>;
}

export function Stat({ label, children, mono = false }: { label: string; children: ReactNode; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <SmallLabel>{label}</SmallLabel>
      <div className={`mt-1 text-[15px] leading-[22px] text-text ${mono ? 'font-mono text-[14px]' : ''}`}>{children}</div>
    </div>
  );
}

/** Muted bullet list for "why" reasons. */
export function Reasons({ items, className = '' }: { items: string[]; className?: string }) {
  if (items.length === 0) return null;
  return (
    <ul className={`flex flex-col gap-1.5 ${className}`}>
      {items.map((r) => (
        <li key={r} className="flex gap-2.5 text-[13px] leading-[19px] text-muted">
          <span aria-hidden className="mt-[7px] size-1 shrink-0 rounded-full bg-faint" />
          <span className="min-w-0">{r}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * You -> friend(s) -> them, drawn as avatars joined by the accent thread. Works for any path length.
 * Horizontal when its container is at least 28rem wide, a short vertical thread otherwise.
 */
export function PathChain({ path }: { path: PathResult }) {
  const people = path.people;
  if (people.length < 2) return null;
  const last = people.length - 1;
  const tone = (i: number) => (i === 0 ? 'you' : i === last ? 'soft' : 'solid') as 'you' | 'solid' | 'soft';
  const name = (i: number) => (i === 0 ? 'You' : people[i].name);
  const role = (i: number) => (i === 0 ? null : i === last ? null : 'Mutual friend');
  return (
    <div className="@container rounded-[12px] border border-border bg-surface-2/60 px-4 py-4 sm:px-5">
      <ol className="sr-only">
        {people.map((p, i) => (
          <li key={p.id}>{name(i)}{i > 0 ? `, ${path.steps[i - 1]?.label ?? ''}` : ''}</li>
        ))}
      </ol>

      {/* Phones: vertical thread. */}
      <div aria-hidden className="flex flex-col @md:hidden">
        {people.map((p, i) => (
          <div key={p.id} className="relative flex gap-3 pb-4 last:pb-0">
            {i < last && <span className="absolute bottom-0 left-[15px] top-8 w-[2px] rounded-full bg-accent" />}
            <Monogram name={p.name} person={p} size={32} tone={tone(i)} />
            <div className="min-w-0 pt-0.5">
              <div className="truncate text-[14px] font-medium leading-[18px]">{name(i)}</div>
              {i > 0 && <div className="mt-0.5 text-[12px] leading-[16px] text-muted">{path.steps[i - 1]?.label}</div>}
            </div>
          </div>
        ))}
      </div>

      {/* Wider: one line. Connector labels sit above the thread, between the avatars. */}
      <div aria-hidden className="hidden items-start pt-4 @md:flex">
        {people.map((p, i) => (
          <div key={p.id} className={`flex items-start ${i < last ? 'min-w-0 flex-1' : 'shrink-0'}`}>
            <div className="flex w-[84px] shrink-0 flex-col items-center text-center">
              <Monogram name={p.name} person={p} size={40} tone={tone(i)} />
              <div className="mt-2 line-clamp-2 w-full break-words text-[13px] font-medium leading-[17px]">{name(i)}</div>
              {role(i) && <div className="text-[11px] leading-[14px] text-faint">{role(i)}</div>}
            </div>
            {i < last && (
              <div className="relative mx-[-22px] mt-[19px] min-w-[44px] flex-1">
                <div className="h-[2px] rounded-full bg-accent" />
                <div className="absolute inset-x-[28px] -top-[19px] truncate text-center text-[11px] leading-[14px] text-muted" title={path.steps[i]?.label}>
                  {path.steps[i]?.label}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CopyButton({ text, label = 'Copy', onFallback }: { text: string; label?: string; onFallback?: () => void }) {
  const [state, setState] = useState<'idle' | 'ok' | 'fail'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = async () => {
    let next: 'ok' | 'fail' = 'ok';
    try { await navigator.clipboard.writeText(text); } catch { next = 'fail'; onFallback?.(); }
    setState(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 2200);
  };
  return (
    <Button onClick={copy} aria-live="polite">
      {state === 'ok' ? <><CheckIcon /> Copied</> : state === 'fail' ? 'Select the text and copy' : label}
    </Button>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-[10px] bg-surface-2 ${className}`} />;
}

/** Field style shared by the textareas and selects in the dialogs. */
export const fieldClass =
  'w-full rounded-[12px] border border-border bg-surface px-3.5 py-2.5 text-[15px] leading-[22px] text-text outline-none ' +
  'placeholder:text-faint transition-[border-color,box-shadow] duration-150 hover:border-border-strong ' +
  'focus-visible:border-accent focus-visible:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_30%,transparent)]';

/** Big bold page heading with a muted subline, Studio-style. */
export function PageHeader({ title, sub, action, eyebrow }: { title: ReactNode; sub?: ReactNode; action?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <header className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {eyebrow && <div className="mb-3">{eyebrow}</div>}
        <h1 className="text-[34px] font-bold leading-[38px] tracking-[-0.035em] text-text sm:text-[44px] sm:leading-[48px] lg:text-[52px] lg:leading-[56px]">
          {title}
        </h1>
        {sub && <p className="mt-3 max-w-[600px] text-[15px] leading-[23px] text-muted sm:text-[16px] sm:leading-[25px]">{sub}</p>}
      </div>
      {action && <div className="flex shrink-0 gap-2">{action}</div>}
    </header>
  );
}

/** Content column inside the app shell's main panel. */
export const pageClass = 'mx-auto w-full max-w-[1120px] min-[900px]:pt-4';
