'use client';

import Link from 'next/link';
import { ChevronDownIcon } from '@/components/ui/icons';
import type { ViewerState } from './useViewer';

/** Top bar for the campaigns pages: wordmark, links, and the "view as" switcher. */
export function CampaignsNav({ viewer }: { viewer: ViewerState }) {
  const { uploaders, viewerId, myId, setViewer, withViewer } = viewer;
  return (
    <header className="sticky top-0 z-30 h-14 border-b border-border bg-bg">
      <nav aria-label="Main" className="mx-auto flex h-full max-w-[1280px] items-center justify-between gap-3 px-4 md:px-6 lg:px-[72px]">
        <div className="flex min-w-0 items-center gap-4 sm:gap-6">
          <Link href="/" className="font-display text-[22px] leading-none tracking-[-0.01em]" aria-label="Weft, home">Weft</Link>
          <Link href={withViewer('/campaigns')} className="text-[13px] text-text">Campaigns</Link>
          <Link href={withViewer('/explore')} className="text-[13px] text-muted transition-colors duration-[160ms] hover:text-text">
            <span className="sm:hidden">Web</span><span className="hidden sm:inline">Explore the web</span>
          </Link>
        </div>
        {uploaders.length > 0 && viewerId && (
          <label className="relative flex min-w-0 items-center gap-2 text-[13px] text-muted">
            <span className="hidden shrink-0 sm:inline">View as</span>
            <span className="relative min-w-0">
              <select
                aria-label="View campaigns as"
                value={viewerId}
                onChange={(e) => setViewer(e.target.value)}
                className="h-9 w-full max-w-[150px] cursor-pointer appearance-none truncate rounded-full border border-border bg-surface pl-3 pr-8 text-[13px] text-text transition-colors duration-[160ms] hover:border-faint sm:max-w-[220px]"
              >
                {uploaders.map((u) => (
                  <option key={u.id} value={u.id}>{u.name}{u.id === myId ? ' (you)' : u.isSeed ? ' · demo' : ''}</option>
                ))}
              </select>
              <ChevronDownIcon className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
            </span>
          </label>
        )}
      </nav>
    </header>
  );
}
