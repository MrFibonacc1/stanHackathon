'use client';

import { AlertCircle, ArrowLeft, ArrowRight } from 'lucide-react';
import { useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { isPreview } from './useAccount';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { Wordmark } from '@/components/shell/Wordmark';
import { ButtonLink, Spinner } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { TONES, type Tone } from './scenes';
import { Monster } from '@/components/buddy/Monster';
import { colorValue, usePrefs } from '@/components/buddy/Buddy';

/* ---------- background: warm yellow with loose dotted curves (deep navy at night) ---------- */

function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#FFE27A] dark:bg-[#121220]">
      {/* soft colour glows */}
      <div className="absolute -left-[10%] top-[-20%] h-[70vh] w-[60vw] rounded-full bg-[#FF9BC8]/40 blur-[120px] dark:bg-[#8B5CF6]/30" />
      <div className="absolute -right-[10%] bottom-[-25%] h-[70vh] w-[60vw] rounded-full bg-white/50 blur-[120px] dark:bg-[#EC4899]/20" />
      <div className="absolute left-1/2 top-1/3 h-[50vh] w-[40vw] -translate-x-1/2 rounded-full bg-[#7CC4FF]/25 blur-[140px] dark:bg-[#3BA3F5]/15" />
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" fill="none">
        <g className="stroke-white/60 dark:stroke-white/[0.035]" strokeWidth="2">
          <path d="M-40 160C220 40 420 260 700 150S1180 -20 1500 120" />
          <path d="M-60 720C200 560 380 860 720 720S1160 520 1500 640" />
          <path d="M1180 -40C1080 220 1340 360 1240 620S1120 900 1220 980" />
          <path d="M160 960C260 700 40 560 140 300S300 -40 220 -80" />
        </g>
        <g className="fill-white/80 dark:fill-white/[0.05]">
          {[[262, 92], [700, 150], [1060, 64], [400, 812], [1000, 600], [1268, 420], [128, 420], [1210, 760]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="8" />)}
        </g>
      </svg>
    </div>
  );
}

/** Light stays light on the yellow; dark mode keeps the app's own colours. */
export const cardClass = 'rounded-[32px] bg-white shadow-[0_24px_60px_-24px_rgba(120,80,0,0.35)] dark:bg-surface dark:shadow-[0_24px_60px_-24px_rgba(0,0,0,0.7)]';

function Progress({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex items-center justify-center gap-2" aria-label="Progress">
      {steps.map((s, i) => (
        <li key={s} aria-current={i === current ? 'step' : undefined} title={s}>
          <span className={cn('block h-2.5 rounded-full transition-all duration-300',
            i === current ? 'w-8 bg-[#2B2B3A] dark:bg-white' : i < current ? 'w-2.5 bg-[#2B2B3A]/60 dark:bg-white/60' : 'w-2.5 bg-white dark:bg-white/15')} />
          <span className="sr-only">{s}{i === current ? ' (current)' : ''}</span>
        </li>
      ))}
    </ol>
  );
}

/** Sign-in and onboarding: a playful yellow page; each step is a StepCard. */
export function OnboardingShell({ children, steps, current, aside }: {
  children: ReactNode;
  steps?: string[];
  current?: number;
  /** Kept for callers; cards size themselves. */
  wide?: boolean;
  aside?: ReactNode;
}) {
  return (
    <div className="relative isolate flex min-h-dvh flex-col text-text">
      <Backdrop />
      <header className="flex shrink-0 items-center gap-3 px-5 py-4 sm:px-8">
        <span className="rounded-full bg-white/70 px-3 py-2 backdrop-blur dark:bg-white/5"><Wordmark href="/" size="sm" /></span>
        <div className="ml-auto flex items-center gap-2">
          <PreviewPill />
          {aside}<span className="rounded-full bg-white/70 backdrop-blur dark:bg-white/5"><ThemeToggle compact /></span></div>
      </header>
      <main className="flex flex-1 flex-col items-center px-4 pb-16 pt-6 sm:px-6">
        {steps && typeof current === 'number' && <div className="mb-6"><Progress steps={steps} current={current} /></div>}
        <div className="flex w-full flex-1 items-start justify-center sm:items-center">{children}</div>
      </main>
      <Greeter />
    </div>
  );
}

function PreviewPill() {
  const on = useSyncExternalStore(() => () => {}, isPreview, () => false);
  if (!on) return null;
  return (
    <a href="/onboarding?preview=0" title="Leave preview" className="rounded-full bg-[#2B2B3A] px-3 py-1.5 text-[12px] font-semibold text-white dark:bg-white dark:text-[#2B2B3A]">
      Preview · nothing is saved
    </a>
  );
}

/** Momo cheering from the corner while you set up. */
function Greeter() {
  const prefs = usePrefs();
  return (
    <div aria-hidden className="pointer-events-none fixed bottom-[-14px] right-6 -z-[1] hidden animate-[momo-bob_3.2s_ease-in-out_infinite] drop-shadow-[0_10px_18px_rgba(0,0,0,0.25)] motion-reduce:animate-none xl:block">
      <Monster color={colorValue(prefs.color)} size={88} wave />
    </div>
  );
}

/** One step: a big pastel illustration on top, then the title and the step's content. */
export function StepCard({ art, tone = 'sky', width = 'narrow', children }: { art?: ReactNode; tone?: Tone; width?: 'narrow' | 'mid' | 'wide'; children: ReactNode }) {
  const t = TONES[tone];
  return (
    <section
      className={cn(cardClass, 'w-full animate-rise overflow-hidden dark:bg-[color-mix(in_oklab,var(--tone-deep)_7%,var(--surface))] dark:ring-1 dark:ring-[color-mix(in_oklab,var(--tone-deep)_25%,transparent)]', width === 'wide' ? 'max-w-[920px]' : width === 'mid' ? 'max-w-[680px]' : 'max-w-[480px]')}
      style={{ '--tone-bg': t.bg, '--tone-btn': t.btn, '--tone-ink': t.ink, '--tone-deep': t.deep } as CSSProperties}
    >
      {art && (
        <div className="m-3 mb-0 h-[170px] overflow-hidden rounded-[24px] bg-[var(--tone-bg)] px-6 pt-4 sm:h-[190px]">{art}</div>
      )}
      <div className="px-6 pb-7 pt-7 sm:px-9 sm:pb-9">{children}</div>
    </section>
  );
}

export function StepTitle({ eyebrow, title, sub }: { eyebrow?: string; title: ReactNode; sub?: ReactNode; mark?: boolean }) {
  return (
    <div className="mx-auto mb-7 max-w-[520px] text-center">
      {eyebrow && <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-[var(--tone-ink,var(--muted))] dark:text-[color-mix(in_oklab,var(--tone-deep)_80%,white)]">{eyebrow}</p>}
      <h1 className="text-[28px] font-bold leading-[1.1] tracking-[-0.035em] [text-wrap:balance] sm:text-[32px]">{title}</h1>
      {sub && <p className="mx-auto mt-3 max-w-[420px] text-[15px] leading-[1.55] text-muted [text-wrap:pretty]">{sub}</p>}
    </div>
  );
}

/** Soft pastel pill in the step's colour, like the reference cards. */
export function ToneButton({ children, className, ...rest }: React.ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[var(--tone-deep,var(--accent))] px-7 text-[15px] font-semibold text-white shadow-[0_12px_28px_-12px_var(--tone-deep,var(--accent))]',
        'transition-[filter,background-color,color] duration-150 hover:brightness-95 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-faint disabled:shadow-none disabled:hover:brightness-100',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/** Back + main action for a step. */
export function StepNav({ onBack, onNext, nextLabel = 'Continue', disabled, saving, error, extra, hint }: {
  onBack?: () => void; onNext: () => void; nextLabel?: string; disabled?: boolean; saving?: boolean; error?: string | null; extra?: ReactNode; hint?: string | null;
}) {
  return (
    <div className="mt-8">
      {error && <div className="mb-4"><ErrorLine>{error}</ErrorLine></div>}
      <div className="flex flex-col items-center gap-3">
        <ToneButton onClick={onNext} disabled={disabled || saving} className="w-full max-w-[280px]">
          {saving ? 'Saving…' : nextLabel}{!saving && <ArrowRight size={17} strokeWidth={2} aria-hidden />}
        </ToneButton>
        {hint && disabled && <p className="text-[12px] text-faint">{hint}</p>}
        <div className="flex items-center gap-4">
          {onBack && (
            <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-[14px] text-muted hover:text-text">
              <ArrowLeft size={15} aria-hidden />Back
            </button>
          )}
          {extra}
        </div>
      </div>
    </div>
  );
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="grid min-h-[40vh] place-items-center text-[#2B2B3A] dark:text-muted">
      <span className="flex items-center gap-2 text-[14px]"><Spinner size={16} />{label}…</span>
    </div>
  );
}

export function ErrorLine({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex items-start justify-center gap-2 text-center text-[13px] leading-[18px] text-danger">
      <AlertCircle size={15} className="mt-px shrink-0" aria-hidden />{children}
    </p>
  );
}

/** Shown when the server has no Supabase keys yet (503). */
export function AccountsUnavailable() {
  return (
    <StepCard tone="lemon">
      <StepTitle title="Accounts aren't set up yet" sub="Sign-in is switched off on this server for now. You can still try everything with the demo." />
      <div className="flex flex-wrap justify-center gap-2">
        <ButtonLink href="/explore?demo=1">Try the demo</ButtonLink>
        <ButtonLink href="/" variant="secondary">Home</ButtonLink>
      </div>
    </StepCard>
  );
}

export const textareaClass =
  'w-full rounded-[16px] border-2 border-transparent bg-surface-2/70 px-4 py-3 text-[15px] leading-[22px] text-text outline-none transition-[border-color,background-color] duration-150 ' +
  'placeholder:text-faint hover:bg-surface-2 focus:border-[var(--tone-deep,var(--accent))] focus:bg-transparent';

export const inputClass =
  'h-12 w-full rounded-full border-2 border-transparent bg-surface-2/70 px-5 text-[15px] text-text outline-none transition-[border-color,background-color] duration-150 ' +
  'placeholder:text-faint hover:bg-surface-2 focus:border-[var(--tone-deep,var(--accent))] focus:bg-transparent';

export const selectClass =
  'h-11 w-full rounded-full border-2 border-transparent bg-surface-2/70 px-4 text-[15px] text-text outline-none hover:bg-surface-2 focus:border-[var(--tone-deep,var(--accent))]';

/** Pastel tile toggle used for multi-picks. */
export function PickTile({ on, onClick, icon, label }: { on: boolean; onClick: () => void; icon: ReactNode; label: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'flex flex-col items-center gap-2.5 rounded-[20px] border-2 px-3 py-4 text-center transition-[border-color,background-color,box-shadow] duration-200',
        on ? 'border-[var(--tone-deep)] bg-[var(--tone-bg)] text-[#2B2B3A] shadow-[0_0_26px_-8px_var(--tone-deep)]' : 'border-transparent bg-surface-2/70 hover:bg-surface-2',
      )}
    >
      <span className={cn('grid size-11 place-items-center rounded-2xl transition-colors', on ? 'bg-[var(--tone-deep)] text-white' : 'bg-white text-[#2B2B3A] dark:bg-bg dark:text-text')}>{icon}</span>
      <span className="text-[13px] font-semibold leading-[1.25]">{label}</span>
    </button>
  );
}
