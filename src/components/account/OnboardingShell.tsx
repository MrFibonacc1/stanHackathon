'use client';

import { AlertCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { WeftMark, Wordmark } from '@/components/shell/Wordmark';
import { ButtonLink, Spinner } from '@/components/ui';
import { cn } from '@/components/ui/cn';

/** A blurred, static sketch of the app behind the dialog, so onboarding feels like a layer over the product. */
function Backdrop({ open = false }: { open?: boolean }) {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-bg">
      <div className="absolute inset-0 flex scale-[1.03] blur-[6px]">
        <div className="hidden w-[264px] shrink-0 flex-col gap-3 border-r border-border p-5 md:flex">
          <div className="h-7 w-32 rounded-md bg-surface-2" />
          {Array.from({ length: 8 }, (_, i) => <div key={i} className="h-8 rounded-md bg-surface-2/70" style={{ width: `${60 + ((i * 17) % 35)}%` }} />)}
        </div>
        <div className="flex-1 p-8 md:p-12">
          <div className="h-10 w-72 rounded-lg bg-surface-2" />
          <div className="mt-3 h-4 w-96 max-w-full rounded bg-surface-2/70" />
          <div className="mt-10 h-48 rounded-[20px] bg-gradient-to-br from-accent/40 via-accent/15 to-transparent" />
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => <div key={i} className="h-40 rounded-[16px] bg-surface-2" />)}
          </div>
        </div>
      </div>
      <div className={cn('absolute inset-0', open ? 'bg-bg/80 backdrop-blur-[10px]' : 'bg-[var(--scrim)] backdrop-blur-[2px]')} />
      <div className="absolute left-1/2 top-[-20%] h-[60vh] w-[80vw] -translate-x-1/2 rounded-full bg-accent/20 blur-[120px]" />
    </div>
  );
}

function Progress({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex gap-2" aria-label="Progress">
      {steps.map((s, i) => (
        <li key={s} className="min-w-0 flex-1" aria-current={i === current ? 'step' : undefined}>
          <div className={cn('h-1.5 rounded-full transition-colors duration-300', i <= current ? 'bg-accent' : 'bg-surface-2')} />
          <span className={cn('mt-2 hidden truncate text-[12px] sm:block', i === current ? 'font-medium text-text' : 'text-faint')}>{s}</span>
        </li>
      ))}
    </ol>
  );
}

/** Sign-in and onboarding: open content (no box) over a blurred sketch of the app. */
export function OnboardingShell({ children, steps, current, wide = false, aside }: {
  children: ReactNode;
  steps?: string[];
  current?: number;
  wide?: boolean;
  aside?: ReactNode;
}) {
  const width = wide ? 'max-w-[980px]' : 'max-w-[600px]';
  const progress = steps && typeof current === 'number' ? <Progress steps={steps} current={current} /> : null;
  return (
    <div className="relative isolate flex min-h-dvh flex-col text-text">
      <Backdrop open />
      <header className="flex items-center gap-3 px-5 pt-5 sm:px-8 sm:pt-6">
        <Wordmark href="/" size="sm" />
        <div className="ml-auto flex items-center gap-2">{aside}<ThemeToggle compact /></div>
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pb-20 pt-8 sm:items-center sm:px-6 sm:pt-6">
        <div className={cn('w-full', width)}>
          {progress && <div className="mx-auto mb-12 max-w-[560px]">{progress}</div>}
          {children}
        </div>
      </main>
    </div>
  );
}

export function StepTitle({ eyebrow, title, sub, mark = false }: { eyebrow?: string; title: ReactNode; sub?: ReactNode; mark?: boolean }) {
  return (
    <div className="mx-auto mb-10 max-w-[560px] text-center">
      {mark && (
        <div className="relative mx-auto mb-7 grid size-16 place-items-center">
          <span aria-hidden className="absolute inset-0 rounded-[20px] bg-accent/40 blur-xl" />
          <WeftMark size={64} className="relative drop-shadow-[0_8px_24px_rgba(0,0,0,0.25)]" />
        </div>
      )}
      {eyebrow && <p className="mb-3 text-[13px] font-medium text-accent">{eyebrow}</p>}
      <h1 className="text-[30px] font-semibold leading-[1.1] tracking-[-0.04em] [text-wrap:balance] sm:text-[40px]">{title}</h1>
      {sub && <p className="mx-auto mt-4 max-w-[480px] text-[16px] leading-[1.6] text-muted [text-wrap:pretty] sm:text-[17px]">{sub}</p>}
    </div>
  );
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="grid min-h-[40vh] place-items-center text-muted">
      <span className="flex items-center gap-2 text-[14px]"><Spinner size={16} />{label}…</span>
    </div>
  );
}

export function ErrorLine({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-2 text-[13px] leading-[18px] text-danger">
      <AlertCircle size={15} className="mt-px shrink-0" aria-hidden />{children}
    </p>
  );
}

/** Shown when the server has no Supabase keys yet (503). */
export function AccountsUnavailable() {
  return (
    <div className="rounded-lg border border-border bg-surface p-6 text-center">
      <h1 className="text-[20px] font-semibold tracking-[-0.02em]">Accounts aren&apos;t set up yet</h1>
      <p className="mt-2 text-[14px] leading-[21px] text-muted">
        Sign-in is switched off on this server for now. You can still try everything with the demo.
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <ButtonLink href="/explore?demo=1">Try the demo</ButtonLink>
        <ButtonLink href="/" variant="secondary">Home</ButtonLink>
      </div>
    </div>
  );
}

export const textareaClass =
  'w-full rounded-md border border-border bg-surface px-3 py-2.5 text-[15px] leading-[22px] text-text outline-none transition-[border-color,box-shadow] duration-150 ' +
  'hover:border-border-strong focus:border-accent focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_30%,transparent)]';

export const selectClass =
  'h-11 w-full rounded-md border border-border bg-surface px-3 text-[15px] text-text outline-none hover:border-border-strong focus:border-accent';
