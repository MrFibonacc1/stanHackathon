'use client';

import { useRef, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/components/ui/cn';

/* ---------- illustrations: small scenes on a gradient tile, original drawings ---------- */

/** Creator: a phone filming, a play button, a heart and sparkles. */
export function CreatorArt({ size = 72 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 72 72" fill="none" aria-hidden>
      <defs>
        <linearGradient id="cr-bg" x1="0" y1="0" x2="72" y2="72" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FF7AB6" /><stop offset="1" stopColor="#8B5CF6" />
        </linearGradient>
      </defs>
      <rect width="72" height="72" rx="20" fill="url(#cr-bg)" />
      <circle cx="58" cy="12" r="18" fill="#fff" opacity=".12" />
      {/* phone */}
      <rect x="22" y="14" width="26" height="44" rx="6" fill="#fff" />
      <rect x="25" y="19" width="20" height="31" rx="3" fill="#F3E8FF" />
      <rect x="31" y="53" width="8" height="2" rx="1" fill="#E9D5FF" />
      {/* play */}
      <circle cx="35" cy="34.5" r="7.5" fill="#8B5CF6" />
      <path d="M33 31v7l5.6-3.5L33 31Z" fill="#fff" />
      {/* heart */}
      <path d="M52.5 43.2c-1.3-2.6-5.6-2-5.6 1.1 0 2.6 3.5 4.6 5.6 6 2.1-1.4 5.6-3.4 5.6-6 0-3.1-4.3-3.7-5.6-1.1Z" fill="#FF4D8D" stroke="#fff" strokeWidth="1.5" />
      {/* sparkles */}
      <path d="M14 22l1.4 3.1L18.5 26.5l-3.1 1.4L14 31l-1.4-3.1-3.1-1.4 3.1-1.4L14 22Z" fill="#FFE27A" />
      <path d="M55 22l.9 1.9 1.9.9-1.9.9-.9 1.9-.9-1.9-1.9-.9 1.9-.9.9-1.9Z" fill="#fff" />
    </svg>
  );
}

/** Business: a little shop front with an awning and a rising chart. */
export function BusinessArt({ size = 72 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 72 72" fill="none" aria-hidden>
      <defs>
        <linearGradient id="bz-bg" x1="0" y1="0" x2="72" y2="72" gradientUnits="userSpaceOnUse">
          <stop stopColor="#38BDF8" /><stop offset="1" stopColor="#2563EB" />
        </linearGradient>
      </defs>
      <rect width="72" height="72" rx="20" fill="url(#bz-bg)" />
      <circle cx="14" cy="60" r="18" fill="#fff" opacity=".12" />
      {/* shop */}
      <rect x="15" y="30" width="34" height="26" rx="3" fill="#fff" />
      <path d="M13 24h38l-2.5 8H15.5L13 24Z" fill="#FFD166" />
      <path d="M19.3 24l-1 8M25.6 24l-.5 8M31.9 24v8M38.2 24l.5 8M44.5 24l1 8" stroke="#F59E0B" strokeWidth="2.4" />
      <rect x="20" y="38" width="10" height="18" rx="1.5" fill="#BFDBFE" />
      <rect x="34" y="38" width="10" height="8" rx="1.5" fill="#DBEAFE" />
      <circle cx="27.5" cy="47.5" r="1" fill="#2563EB" />
      {/* chart bubble */}
      <rect x="40" y="9" width="22" height="17" rx="5" fill="#fff" />
      <path d="M44 21.5l4.5-4 3.5 2.5 6-6" stroke="#22C55E" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M55 14h3v3" stroke="#22C55E" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ---------- glow card: a soft light follows the cursor; no lift ---------- */

export function GlowCard({ glow, selected, children, className, ...rest }: {
  glow: string;                    // rgb triplet, e.g. "236 72 153"
  selected: boolean;
  children: ReactNode;
  className?: string;
} & Omit<React.ComponentProps<'button'>, 'className' | 'children'>) {
  const ref = useRef<HTMLButtonElement>(null);
  const move = (e: React.PointerEvent<HTMLButtonElement>) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--gx', `${e.clientX - r.left}px`);
    el.style.setProperty('--gy', `${e.clientY - r.top}px`);
  };
  return (
    <button
      ref={ref}
      type="button"
      onPointerMove={move}
      style={{ '--glow': glow } as CSSProperties}
      className={cn(
        'group relative isolate overflow-hidden rounded-[24px] border bg-surface text-left transition-[border-color,box-shadow] duration-300',
        selected
          ? 'border-[rgb(var(--glow)/0.7)] shadow-[0_0_0_1px_rgb(var(--glow)/0.5),0_0_40px_-6px_rgb(var(--glow)/0.55)]'
          : 'border-border hover:border-[rgb(var(--glow)/0.45)] hover:shadow-[0_0_36px_-10px_rgb(var(--glow)/0.5)]',
        className,
      )}
      {...rest}
    >
      {/* cursor spotlight */}
      <span
        aria-hidden
        className={cn('pointer-events-none absolute inset-0 -z-10 transition-opacity duration-300', selected ? 'opacity-70' : 'opacity-0 group-hover:opacity-100')}
        style={{ background: 'radial-gradient(420px circle at var(--gx, 50%) var(--gy, 30%), rgb(var(--glow) / 0.16), transparent 60%)' }}
      />
      {/* top wash when selected */}
      <span
        aria-hidden
        className={cn('pointer-events-none absolute inset-x-0 top-0 -z-10 h-32 transition-opacity duration-300', selected ? 'opacity-100' : 'opacity-0')}
        style={{ background: 'linear-gradient(180deg, rgb(var(--glow) / 0.14), transparent)' }}
      />
      {children}
    </button>
  );
}
