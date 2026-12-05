'use client';

import { Bell } from 'lucide-react';
import Link from 'next/link';
import { Suspense, useEffect, useId, useRef, useState } from 'react';
import type { CreatorDashboard } from '@/lib/api-client';
import { cn } from '@/components/ui/cn';
import { useViewer } from '@/components/campaigns/useViewer';
import { loadDashboard, timeAgo, withViewer } from './data';

type Align = 'left' | 'right';

function BellButton({ count, open, onClick, controls, disabled }: { count: number; open?: boolean; onClick?: () => void; controls?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={count > 0 ? `Notifications, ${count} need you` : 'Notifications'}
      aria-expanded={controls ? !!open : undefined}
      aria-controls={controls}
      title="Notifications"
      className={cn(
        'relative grid size-9 place-items-center rounded-sm text-muted transition-colors duration-[160ms] hover:bg-surface-2 hover:text-text',
        open && 'bg-surface-2 text-text',
      )}
    >
      <Bell size={19} strokeWidth={1.75} aria-hidden />
      {count > 0 && (
        <span className="num absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-pill bg-accent px-1 text-[10px] font-semibold leading-none text-white dark:text-accent-ink">
          {count > 9 ? '9+' : count}
        </span>
      )}
    </button>
  );
}

function BellInner({ align }: { align: Align }) {
  const { viewerId, status } = useViewer();
  const [data, setData] = useState<{ for: string; d: CreatorDashboard } | null>(null);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const key = status === 'ready' ? viewerId : null;
  useEffect(() => {
    if (!key) return;
    let alive = true;
    loadDashboard(key)
      .then((d) => alive && setData({ for: key, d }))
      .catch(() => alive && setData(null)); // fail quietly (403 = no data yet)
    return () => { alive = false; };
  }, [key]);

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', esc); };
  }, [open]);

  const d = data && data.for === key ? data.d : null;
  if (!d) return <BellButton count={0} disabled={!key} />;
  const items = d.notifications.slice(0, 8);

  return (
    <div ref={wrap} className="relative">
      <BellButton count={d.unread} open={open} onClick={() => setOpen((o) => !o)} controls={menuId} />
      {open && (
        <div
          id={menuId}
          className={cn(
            'absolute top-full z-50 mt-2 w-[min(340px,calc(100vw-24px))] overflow-hidden rounded-lg border border-border bg-surface shadow-md',
            align === 'right' ? 'right-0' : 'left-0',
          )}
        >
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <span className="text-[14px] font-semibold">Notifications</span>
            {d.unread > 0 && <span className="text-[12px] text-accent">{d.unread} need you</span>}
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-6 text-center text-[13px] text-muted">Nothing new yet.</p>
          ) : (
            <ul className="max-h-[360px] overflow-y-auto py-1">
              {items.map((n) => (
                <li key={n.id}>
                  <Link
                    href={withViewer(n.href, key)}
                    onClick={() => setOpen(false)}
                    className="flex gap-3 px-4 py-2.5 hover:bg-surface-2"
                  >
                    <span aria-hidden className={cn('mt-[7px] size-1.5 shrink-0 rounded-full', n.actionable ? 'bg-accent' : 'bg-transparent')} />
                    <span className="min-w-0">
                      <span className="line-clamp-2 text-[13px] leading-[18px] text-text">{n.text}</span>
                      <span className="mt-0.5 block text-[12px] text-faint">{timeAgo(n.at)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link
            href={withViewer('/home', key)}
            onClick={() => setOpen(false)}
            className="block border-t border-border px-4 py-2.5 text-center text-[13px] font-medium text-accent hover:bg-surface-2"
          >
            Open home
          </Link>
        </div>
      )}
    </div>
  );
}

/** Bell with the count of things that need you, and a small dropdown of recent notifications. */
export function NotificationBell({ align = 'left', className }: { align?: Align; className?: string }) {
  return (
    <div className={className}>
      <Suspense fallback={<BellButton count={0} disabled />}>
        <BellInner align={align} />
      </Suspense>
    </div>
  );
}
