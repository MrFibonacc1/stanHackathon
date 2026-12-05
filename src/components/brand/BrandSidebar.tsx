'use client';

import {
  Clapperboard,
  LayoutDashboard,
  Megaphone,
  PanelLeft,
  Plus,
  Settings,
  Sparkles,
  Store,
  TrendingUp,
  Users,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { WeftMark, Wordmark } from '@/components/shell/Wordmark';
import { Avatar } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { useAdvertiser } from './session';

export type BrandActive = 'overview' | 'campaigns' | 'creators' | 'videos' | 'trending' | 'features' | 'profile' | 'new' | 'settings';

const NAV: { id: BrandActive; href: string; label: string; Icon: LucideIcon }[] = [
  { id: 'overview', href: '/brand/dashboard', label: 'Overview', Icon: LayoutDashboard },
  { id: 'campaigns', href: '/brand/campaigns', label: 'Campaigns', Icon: Megaphone },
  { id: 'creators', href: '/brand/creators', label: 'Creators', Icon: Users },
  { id: 'videos', href: '/brand/videos', label: 'Videos', Icon: Clapperboard },
  { id: 'trending', href: '/brand/trending', label: 'Trending', Icon: TrendingUp },
];

const GROW: { id: BrandActive; href: string; label: string; Icon: LucideIcon }[] = [
  { id: 'features', href: '/brand?step=features', label: 'Viral features', Icon: Sparkles },
  { id: 'profile', href: '/brand?step=review', label: 'Business profile', Icon: Store },
];

function NavRow({ href, label, Icon, active, rail, onNavigate }: {
  href: string; label: string; Icon: LucideIcon; active: boolean; rail: boolean; onNavigate?: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      title={rail ? label : undefined}
      className={cn(
        'group flex h-11 items-center gap-3 rounded-md border px-3 text-[15px] leading-5 transition-[background-color,border-color,color] duration-[160ms]',
        active
          ? 'border-border bg-surface font-medium text-text shadow-sm dark:border-transparent dark:bg-surface-3'
          : 'border-transparent text-text/85 hover:bg-surface-2 hover:text-text',
        rail && 'rail:justify-center rail:px-0',
      )}
    >
      <Icon size={20} strokeWidth={1.75} aria-hidden className={cn('shrink-0', active ? 'text-text' : 'text-muted group-hover:text-text')} />
      <span className={cn('min-w-0 flex-1 truncate', rail && 'rail:sr-only')}>{label}</span>
    </Link>
  );
}

/**
 * Brand sidebar body: desktop sidebar (`rail` = may collapse to icons) and the phone drawer.
 * Same look as the creator sidebar, with brand pages only.
 */
export function BrandSidebarContent({ active, rail, onToggleRail, onNavigate, headerExtra }: {
  active?: BrandActive;
  rail: boolean;
  onToggleRail?: () => void;
  onNavigate?: () => void;
  headerExtra?: ReactNode;
}) {
  const session = useAdvertiser();
  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* header: wordmark + collapse */}
      <div className={cn('flex h-16 shrink-0 items-center justify-between gap-2 px-5', rail && 'rail:flex-col rail:justify-center rail:gap-0 rail:px-0')}>
        <span className={cn(rail && 'rail:hidden')}>
          <Wordmark href="/brand/dashboard" />
        </span>
        {rail && (
          <span className="hidden rail:block">
            <Link href="/brand/dashboard" aria-label="Stan Campaigns, brand overview" className="grid size-10 place-items-center">
              <WeftMark size={26} />
            </Link>
          </span>
        )}
        {onToggleRail && (
          <button
            type="button"
            onClick={onToggleRail}
            className={cn(
              'ml-auto grid size-9 place-items-center rounded-sm text-muted transition-colors duration-[160ms] hover:bg-surface-2 hover:text-text',
              rail && 'rail:hidden',
            )}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
          >
            <PanelLeft size={19} strokeWidth={1.75} aria-hidden />
          </button>
        )}
        {headerExtra}
      </div>

      {rail && onToggleRail && (
        <div className="hidden flex-col items-center gap-1 pb-2 rail:flex">
          <button
            type="button"
            onClick={onToggleRail}
            className="grid size-9 place-items-center rounded-sm text-muted transition-colors duration-[160ms] hover:bg-surface-2 hover:text-text"
            aria-label="Expand sidebar"
            title="Expand sidebar"
          >
            <PanelLeft size={19} strokeWidth={1.75} aria-hidden className="-scale-x-100" />
          </button>
        </div>
      )}

      <div className={cn('no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-2')}>
        {/* brand tag + new campaign */}
        <p className={cn('label-caps mb-2 px-3', rail && 'rail:hidden')}>For brands</p>
        <Link
          href="/brand?step=campaign"
          onClick={onNavigate}
          aria-current={active === 'new' ? 'page' : undefined}
          title={rail ? 'New campaign' : undefined}
          className={cn(
            'mb-3 flex h-10 items-center justify-center gap-2 rounded-pill bg-primary px-4 text-[14px] font-medium text-primary-ink shadow-sm transition-opacity duration-150 hover:opacity-90',
            rail && 'rail:mx-auto rail:size-10 rail:px-0',
          )}
        >
          <Plus size={18} strokeWidth={2} aria-hidden className="shrink-0" />
          <span className={cn(rail && 'rail:sr-only')}>New campaign</span>
        </Link>

        <nav aria-label="Brand" className="flex flex-col gap-1">
          {NAV.map((n) => (
            <NavRow key={n.id} href={n.href} label={n.label} Icon={n.Icon} active={active === n.id} rail={rail} onNavigate={onNavigate} />
          ))}
        </nav>
        <div className="mt-6">
          <p className={cn('label-caps mb-1.5 px-3', rail && 'rail:hidden')}>Grow</p>
          <div aria-hidden className={cn('mx-3 mb-2 hidden h-px bg-border', rail && 'rail:block')} />
          <nav aria-label="Grow" className="flex flex-col gap-1">
            {GROW.map((n) => (
              <NavRow key={n.id} href={n.href} label={n.label} Icon={n.Icon} active={active === n.id} rail={rail} onNavigate={onNavigate} />
            ))}
          </nav>
        </div>
      </div>

      {/* footer: settings, brand, theme */}
      <div className="shrink-0 px-3 pb-3">
        <Link
          href="/brand/settings"
          onClick={onNavigate}
          title={rail ? 'Settings' : undefined}
          aria-current={active === 'settings' ? 'page' : undefined}
          className={cn(
            'mt-2 flex h-10 items-center gap-3 rounded-md px-3 text-[14px] transition-colors duration-[160ms]',
            active === 'settings' ? 'bg-surface font-medium text-text shadow-sm dark:bg-surface-3' : 'text-text/85 hover:bg-surface-2 hover:text-text',
            rail && 'rail:justify-center rail:px-0',
          )}
        >
          <Settings size={19} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted" />
          <span className={cn(rail && 'rail:sr-only')}>Settings</span>
        </Link>
        <div className={cn('mt-1 flex h-10 items-center justify-between px-2', rail && 'rail:mt-1 rail:justify-center rail:px-0')}>
          <span className={cn('text-[13px] text-muted', rail && 'rail:hidden')}>Theme</span>
          <ThemeToggle className={cn(rail && 'rail:hidden')} />
          {rail && (
            <span className="hidden rail:block">
              <ThemeToggle compact />
            </span>
          )}
        </div>
        <div className="mt-2 border-t border-border pt-2">
          {session ? (
            <div className={cn('flex h-12 items-center gap-2.5 px-2', rail && 'rail:justify-center rail:px-0')} title={rail ? session.name : undefined}>
              <Avatar name={session.name} size={30} />
              <div className={cn('min-w-0 flex-1', rail && 'rail:hidden')}>
                <p className="truncate text-[14px] font-medium leading-5">{session.name}</p>
                <p className="text-[12px] leading-4 text-faint">{session.token ? 'Brand account' : 'Demo brand'}</p>
              </div>
            </div>
          ) : session === undefined ? (
            <div className="h-12" />
          ) : (
            <Link href="/brand" onClick={onNavigate} className={cn('flex h-12 items-center px-2 text-[14px] text-muted hover:text-text', rail && 'rail:hidden')}>
              Set up your brand
            </Link>
          )}
          <Link
            href="/home"
            onClick={onNavigate}
            className={cn('flex h-9 items-center px-2 text-[13px] text-muted hover:text-text', rail && 'rail:hidden')}
          >
            I&rsquo;m a creator
          </Link>
        </div>
      </div>
    </div>
  );
}
