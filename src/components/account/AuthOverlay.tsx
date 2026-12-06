'use client';

import { X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { Spinner } from '@/components/ui';
import { Wordmark } from '@/components/shell/Wordmark';
import { AuthForm } from './AuthForm';

/** Sign in / create account as a card over the home page (dimmed behind), in the app's own look and theme. */
export function AuthOverlay({ mode }: { mode: 'login' | 'signup' }) {
  const router = useRouter();
  const close = () => router.replace('/', { scroll: false });

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') router.replace('/', { scroll: false }); };
    window.addEventListener('keydown', key);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = prev; };
  }, [router]);

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center sm:p-6">
      <button type="button" aria-label="Close" tabIndex={-1} onClick={close}
        className="absolute inset-0 cursor-default bg-black/40 backdrop-blur-[6px] animate-[fade_180ms_ease-out_both]" />
      <div role="dialog" aria-modal="true" aria-labelledby="auth-title"
        className="relative max-h-[100dvh] w-full overflow-y-auto rounded-t-[24px] border border-border bg-bg p-6 text-text shadow-[0_30px_80px_-20px_rgba(0,0,0,0.45)] animate-[rise_220ms_cubic-bezier(.2,.9,.25,1)_both] sm:max-w-[420px] sm:rounded-[24px] sm:p-7">
        <div className="mb-5 flex items-center justify-between">
          <Wordmark href="/" size="sm" />
          <button type="button" onClick={close} aria-label="Close" className="grid size-9 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text"><X size={18} /></button>
        </div>
        <Suspense fallback={<div className="grid h-60 place-items-center"><Spinner /></div>}>
          <AuthForm mode={mode} />
        </Suspense>
      </div>
    </div>
  );
}
