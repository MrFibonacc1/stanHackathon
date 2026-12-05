'use client';

import { AlertCircle, Check, CircleSlash, LayoutDashboard, Plug, RotateCcw, Rocket } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { Wordmark } from '@/components/shell/Wordmark';
import { Badge, Button, EmptyState } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import type { Failure } from './session';

/* ---------- frame ---------- */

/**
 * Brand-side frame: a slim top bar (wordmark, "Brand" tag, Set up / Dashboard, theme) and a centred
 * column. Lighter than the creator AppShell: brands have no web, no viewer switcher.
 */
export function BrandShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const path = usePathname();
  const links = [
    { href: '/brand', label: 'Set up', Icon: Rocket },
    { href: '/brand/dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  ];
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <header className="sticky top-0 z-30 border-b border-border bg-bg/85 backdrop-blur-xl supports-[backdrop-filter]:bg-bg/75">
        <div className="mx-auto flex h-16 max-w-[1120px] items-center gap-2 px-4 md:px-6">
          <Wordmark href="/" size="sm" />
          <span className="ml-1 hidden sm:block"><Badge tone="outline">For brands</Badge></span>
          <nav aria-label="Brand" className="ml-auto flex items-center gap-1">
            {links.map(({ href, label, Icon }) => {
              const on = path === href;
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={on ? 'page' : undefined}
                  className={cn(
                    'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-[14px] transition-colors duration-150 sm:px-3',
                    on ? 'border-border bg-surface font-medium shadow-sm dark:border-transparent dark:bg-surface-3' : 'border-transparent text-muted hover:bg-surface-2 hover:text-text',
                  )}
                >
                  <Icon size={16} strokeWidth={1.75} aria-hidden className="hidden sm:block" />
                  {label}
                </Link>
              );
            })}
            <span aria-hidden className="mx-1 hidden h-5 w-px bg-border sm:block" />
            <Link href="/upload" className="hidden h-9 items-center rounded-md px-2.5 text-[14px] text-muted hover:bg-surface-2 hover:text-text md:inline-flex">
              I&rsquo;m a creator
            </Link>
            <ThemeToggle compact />
          </nav>
        </div>
      </header>
      <main id="main" className={cn('mx-auto w-full flex-1 px-4 pb-20 pt-8 md:px-6 md:pt-12', wide ? 'max-w-[1120px]' : 'max-w-[880px]')}>
        {children}
      </main>
    </div>
  );
}

export function PageTitle({ title, sub, action }: { title: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <h1 className="text-[32px] font-bold leading-[36px] tracking-[-0.035em] sm:text-[42px] sm:leading-[46px]">{title}</h1>
        {sub && <p className="mt-3 max-w-[620px] text-[15px] leading-[23px] text-muted sm:text-[16px] sm:leading-[25px]">{sub}</p>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap gap-2">{action}</div>}
    </header>
  );
}

/* ---------- step indicator ---------- */

export const STEPS = ['Account', 'Your business', 'Review', 'Viral features', 'Campaign'] as const;
export type StepIndex = 0 | 1 | 2 | 3 | 4;

/** Horizontal steps. Reached steps are buttons; on phones only the current label shows. */
export function StepIndicator({ current, reached, onPick }: { current: StepIndex; reached: number; onPick: (i: StepIndex) => void }) {
  return (
    <nav aria-label="Setup steps" className="mt-8">
      <ol className="flex items-center gap-1.5 sm:gap-2">
        {STEPS.map((label, i) => {
          const done = i < current && i <= reached;
          const on = i === current;
          const can = i <= reached && !on;
          return (
            <li key={label} className={cn('flex min-w-0 items-center gap-1.5 sm:gap-2', i < STEPS.length - 1 && 'flex-1', on && 'shrink-0')}>
              <button
                type="button"
                disabled={!can}
                onClick={() => onPick(i as StepIndex)}
                aria-current={on ? 'step' : undefined}
                // The visible label is hidden below lg, so name the button here.
                aria-label={`${label}${on ? ' (current step)' : done ? ' (done)' : ''}`}
                className={cn(
                  'flex min-w-0 items-center gap-2 rounded-pill py-1 pr-1 text-left transition-colors duration-150',
                  on && 'shrink-0',
                  can && 'hover:text-text',
                )}
              >
                <span
                  className={cn(
                    'num grid size-7 shrink-0 place-items-center rounded-full text-[12px] font-medium',
                    on ? 'bg-primary text-primary-ink' : done ? 'bg-surface-3 text-text' : i <= reached ? 'bg-surface-2 text-text' : 'bg-surface-2 text-faint',
                  )}
                >
                  {done ? <Check size={14} strokeWidth={2.25} aria-hidden /> : i + 1}
                </span>
                <span className={cn('truncate text-[13px] leading-[18px]', on ? 'font-medium text-text' : 'hidden text-muted lg:inline', on && 'inline')}>
                  {label}
                </span>
                <span className="sr-only">{on ? ' (current step)' : done ? ' (done)' : ''}</span>
              </button>
              {i < STEPS.length - 1 && <span aria-hidden className={cn('h-px min-w-3 flex-1', i < reached ? 'bg-border-strong' : 'bg-border')} />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/* ---------- calm progress steps ---------- */

/** A short list of steps that tick over while a slow request runs. The last one stays open until it finishes. */
export function CalmSteps({ steps, every = 1600, title }: { steps: string[]; every?: number; title?: string }) {
  const [at, setAt] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setAt((n) => Math.min(n + 1, steps.length - 1)), every);
    return () => window.clearInterval(t);
  }, [steps.length, every]);
  return (
    <div role="status" aria-live="polite" className="rounded-lg border border-border bg-surface p-5 shadow-sm sm:p-6">
      {title && <p className="mb-4 text-[15px] font-semibold tracking-[-0.01em]">{title}</p>}
      <ol className="flex flex-col gap-3">
        {steps.map((s, i) => (
          <li key={s} className={cn('flex items-center gap-3 text-[14px] leading-5 transition-colors duration-300', i <= at ? 'text-text' : 'text-faint')}>
            <span className="grid size-5 shrink-0 place-items-center">
              {i < at ? (
                <Check size={16} strokeWidth={2} className="text-success" aria-hidden />
              ) : i === at ? (
                <span className="size-2 animate-pulse rounded-full bg-accent" aria-hidden />
              ) : (
                <span className="size-1.5 rounded-full bg-border-strong" aria-hidden />
              )}
            </span>
            {s}
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ---------- failures ---------- */

export function FailureState({ failure, onRetry, onReset }: { failure: Failure; onRetry?: () => void; onReset?: () => void }) {
  if (failure.kind === 'offline') {
    return (
      <EmptyState
        icon={<Plug />}
        title="Brand tools are being switched on"
        actions={onRetry && <Button variant="secondary" onClick={onRetry}><RotateCcw size={16} strokeWidth={1.75} aria-hidden />Check again</Button>}
      >
        The brand side of Stan Campaigns is almost ready on the server. Try again in a minute, or look at the creator side meanwhile.
      </EmptyState>
    );
  }
  if (failure.kind === 'gone' || failure.kind === 'denied') {
    return (
      <EmptyState
        icon={<CircleSlash />}
        title={failure.kind === 'gone' ? 'We could not find this brand' : 'This brand session has expired'}
        actions={onReset && <Button onClick={onReset}>Start again</Button>}
      >
        {failure.kind === 'gone'
          ? 'The brand saved in this browser is no longer on the server (demo data may have been reset).'
          : 'The key saved in this browser is not accepted any more. Set up the brand again to continue.'}
      </EmptyState>
    );
  }
  return (
    <EmptyState
      icon={<AlertCircle />}
      title="Something went wrong"
      actions={onRetry && <Button variant="secondary" onClick={onRetry}><RotateCcw size={16} strokeWidth={1.75} aria-hidden />Try again</Button>}
    >
      {failure.message}
    </EmptyState>
  );
}

export function InlineError({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-danger/30 bg-danger/[0.06] px-3.5 py-2.5 text-[14px] leading-5 text-danger">
      <AlertCircle size={16} strokeWidth={1.75} aria-hidden className="shrink-0" />
      <span className="min-w-0 flex-1">{children}</span>
      {onRetry && <Button variant="ghost" size="sm" onClick={onRetry} className="text-danger">Try again</Button>}
    </div>
  );
}

/* ---------- form pieces ---------- */

export const areaClass =
  'w-full rounded-md border border-border bg-surface px-3.5 py-2.5 text-[15px] leading-[22px] text-text outline-none ' +
  'placeholder:text-faint transition-[border-color,box-shadow] duration-150 hover:border-border-strong ' +
  'focus-visible:border-accent focus-visible:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_30%,transparent)]';

export const selectClass = cn(areaClass, 'h-11 py-0 pr-8');

/** Label + control + hint. The control gets `id` from the render prop. */
export function Field({ label, hint, optional, children, className }: {
  label: string; hint?: ReactNode; optional?: boolean; className?: string; children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-[13px] font-medium leading-[18px] text-text">
        {label}{optional && <span className="font-normal text-faint"> · optional</span>}
      </label>
      {children(id)}
      {hint && <p className="text-[13px] leading-[18px] text-muted">{hint}</p>}
    </div>
  );
}

export function Notice({ children, icon, className }: { children: ReactNode; icon?: ReactNode; className?: string }) {
  return (
    <div role="note" className={cn('flex items-start gap-3 rounded-md border border-border bg-surface-2 px-4 py-3 text-[14px] leading-[21px] text-muted', className)}>
      {icon && <span className="mt-[2px] shrink-0 text-text [&_svg]:size-4">{icon}</span>}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

