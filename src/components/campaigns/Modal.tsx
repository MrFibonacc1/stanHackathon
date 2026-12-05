'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { XIcon } from '@/components/ui/icons';

/** Centered dialog (a bottom sheet on phones). Closes on Escape and on a click outside. */
export function Modal({ title, subtitle, onClose, children, footer, wide = false }: {
  title: ReactNode; subtitle?: ReactNode; onClose: () => void; children: ReactNode;
  /** Pinned action row under the scrolling body. */
  footer?: ReactNode;
  wide?: boolean;
}) {
  const titleId = useId();
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    boxRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [onClose]);

  return (
    <div
      className="animate-fade fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-[2px] sm:items-center sm:p-6"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`flex max-h-[92svh] w-full flex-col rounded-t-[24px] border border-border bg-surface text-text shadow-[var(--shadow-md)] outline-none sm:rounded-[24px] ${wide ? 'sm:max-w-[680px]' : 'sm:max-w-[560px]'}`}
      >
        <div aria-hidden className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-border-strong sm:hidden" />
        <div className="flex items-start justify-between gap-4 px-5 pb-2 pt-4 sm:px-7 sm:pt-7">
          <div className="min-w-0">
            <h2 id={titleId} className="text-[22px] font-bold leading-[28px] tracking-[-0.025em] sm:text-[24px] sm:leading-[30px]">{title}</h2>
            {subtitle && <p className="mt-1.5 text-[14px] leading-[20px] text-muted">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-1.5 -mt-1 grid size-10 shrink-0 place-items-center rounded-full text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <XIcon size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4 sm:px-7 sm:pb-7">{children}</div>
        {footer && (
          <div className="flex flex-col-reverse gap-2 border-t border-border px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:flex-row sm:items-center sm:justify-end sm:px-7 sm:pb-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
