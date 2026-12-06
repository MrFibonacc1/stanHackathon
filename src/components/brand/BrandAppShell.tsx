'use client';

import { ShellKindProvider } from '@/components/shell/ShellKind';
import { Buddy } from '@/components/buddy/Buddy';
import { Menu, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { toggleRail } from '@/components/shell/AppShell';
import { Wordmark } from '@/components/shell/Wordmark';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { cn } from '@/components/ui/cn';
import { BrandSidebarContent, type BrandActive } from './BrandSidebar';

/**
 * App frame for brand pages: the same sidebar look as the creator AppShell (264px, or a 64px icon rail),
 * the main inset panel, and on phones (< 900px) a top bar with a slide-over drawer.
 */
export function BrandAppShell({ children, active, title }: { children: ReactNode; active?: BrandActive; title?: string }) {
  const [drawer, setDrawer] = useState(false);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => {
    setDrawer(false);
    menuBtn.current?.focus();
  }, []);

  useEffect(() => {
    if (!drawer) return;
    closeBtn.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    const mq = window.matchMedia('(min-width: 900px)');
    const wide = () => mq.matches && setDrawer(false);
    document.addEventListener('keydown', key);
    mq.addEventListener('change', wide);
    return () => {
      document.removeEventListener('keydown', key);
      mq.removeEventListener('change', wide);
    };
  }, [drawer, close]);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-bg text-text">
      <aside
        aria-label="Sidebar"
        className={cn(
          'relative hidden h-full w-[264px] shrink-0 border-r border-border bg-bg min-[900px]:block',
          'transition-[width] duration-[240ms] ease-weft rail:w-16 dark:border-r-0',
        )}
      >
        <BrandSidebarContent active={active} rail onToggleRail={toggleRail} />
      </aside>

      <div className={cn('fixed inset-0 z-50 min-[900px]:hidden', drawer ? 'visible' : 'invisible delay-[240ms]')} aria-hidden={!drawer}>
        <div
          className={cn('absolute inset-0 bg-[var(--scrim)] transition-opacity duration-[240ms]', drawer ? 'opacity-100' : 'opacity-0')}
          onClick={close}
        />
        <aside
          role={drawer ? 'dialog' : undefined}
          aria-modal={drawer ? true : undefined}
          aria-label="Menu"
          inert={!drawer}
          className={cn(
            'absolute inset-y-0 left-0 w-[min(300px,86vw)] border-r border-border bg-bg shadow-md',
            'transition-transform duration-[240ms] ease-weft',
            drawer ? 'translate-x-0' : '-translate-x-full',
          )}
        >
          <BrandSidebarContent
            active={active}
            rail={false}
            onNavigate={() => setDrawer(false)}
            headerExtra={
              <button
                ref={closeBtn}
                type="button"
                onClick={close}
                aria-label="Close menu"
                className="grid size-9 place-items-center rounded-sm text-muted hover:bg-surface-2 hover:text-text"
              >
                <X size={20} strokeWidth={1.75} aria-hidden />
              </button>
            }
          />
        </aside>
      </div>

      <div className="flex min-w-0 flex-1 flex-col min-[900px]:dark:pt-2">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-bg px-2 min-[900px]:hidden">
          <button
            ref={menuBtn}
            type="button"
            onClick={() => setDrawer(true)}
            aria-label="Open menu"
            aria-expanded={drawer}
            className="grid size-10 place-items-center rounded-sm text-text hover:bg-surface-2"
          >
            <Menu size={20} strokeWidth={1.75} aria-hidden />
          </button>
          {title ? (
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <Wordmark href="/brand/dashboard" size="sm" showText={false} />
              <span className="truncate text-[15px] font-semibold tracking-[-0.01em]">{title}</span>
            </span>
          ) : (
            <span className="flex-1">
              <Wordmark href="/brand/dashboard" size="sm" />
            </span>
          )}
          <ThemeToggle compact />
        </header>

        <main
          id="main"
          className={cn(
            'relative min-h-0 flex-1 overflow-y-auto overscroll-contain bg-panel',
            'min-[900px]:dark:rounded-tl-xl min-[900px]:dark:border-l min-[900px]:dark:border-t min-[900px]:dark:border-border',
          )}
        >
          <div className="mx-auto w-full max-w-[1180px] px-4 pb-16 pt-6 md:px-6 md:pt-8 min-[900px]:px-10 min-[900px]:pt-10"><ShellKindProvider kind="brand">{children}</ShellKindProvider></div>
        </main>
      </div>
      <Buddy />
    </div>
  );
}
