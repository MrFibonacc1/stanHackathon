'use client';

import { AlertCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { Wordmark } from '@/components/shell/Wordmark';
import { ButtonLink, Spinner } from '@/components/ui';
import { cn } from '@/components/ui/cn';

/** Clean frame for sign-in and onboarding: top bar, optional step bar, centred column. */
export function OnboardingShell({ children, steps, current, wide = false, aside }: {
  children: ReactNode;
  steps?: string[];
  current?: number;
  wide?: boolean;
  aside?: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <header className="sticky top-0 z-30 border-b border-border bg-bg/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1120px] items-center gap-3 px-4 md:px-6">
          <Wordmark href="/" size="sm" />
          <div className="ml-auto flex items-center gap-2">{aside}<ThemeToggle compact /></div>
        </div>
        {steps && typeof current === 'number' && (
          <div className="mx-auto max-w-[1120px] px-4 pb-3 md:px-6">
            <ol className="flex gap-1.5" aria-label="Progress">
              {steps.map((s, i) => (
                <li key={s} className="min-w-0 flex-1">
                  <div className={cn('h-1 rounded-full transition-colors duration-300', i <= current ? 'bg-accent' : 'bg-surface-2')} />
                  <span className={cn('mt-1.5 hidden truncate text-[12px] sm:block', i === current ? 'font-medium text-text' : 'text-muted')}>
                    {s}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </header>
      <main className={cn('mx-auto w-full flex-1 px-4 pb-20 pt-10 md:pt-14', wide ? 'max-w-[880px]' : 'max-w-[560px]')}>{children}</main>
    </div>
  );
}

export function StepTitle({ eyebrow, title, sub }: { eyebrow?: string; title: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-8">
      {eyebrow && <p className="mb-2 font-mono text-[12px] uppercase tracking-[0.08em] text-muted">{eyebrow}</p>}
      <h1 className="text-[30px] font-semibold leading-[36px] tracking-[-0.035em] md:text-[36px] md:leading-[42px]">{title}</h1>
      {sub && <p className="mt-3 text-[15px] leading-[23px] text-muted">{sub}</p>}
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
