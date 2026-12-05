'use client';

import { Check, Clock } from 'lucide-react';
import Link from 'next/link';
import type { PersonId } from '@/lib/types';
import { cn } from '@/components/ui';
import { introsHref } from './shared';
import { INTRO_WITH_LABEL, type IntroWith } from './useOutgoingIntros';

/** Shown in place of "Ask for an intro" once the viewer has asked: links to their intros. */
export function IntroStateLink({ state, viewerId, size = 'md', className }: { state: Exclude<IntroWith, null>; viewerId: PersonId; size?: 'sm' | 'md'; className?: string }) {
  const accepted = state === 'accepted';
  return (
    <Link
      href={introsHref(viewerId)}
      prefetch={false}
      title={accepted ? 'You were introduced. See your intros.' : 'Your request is still open. See your intros.'}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-semibold transition-colors duration-150',
        size === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-10 px-4 text-[15px]',
        accepted ? 'bg-success/10 text-success hover:bg-success/15' : 'bg-surface-2 text-muted hover:text-text',
        className,
      )}
    >
      {accepted ? <Check size={15} strokeWidth={2.4} aria-hidden /> : <Clock size={15} aria-hidden />}
      {accepted ? INTRO_WITH_LABEL.accepted.replace(' ✓', '') : INTRO_WITH_LABEL.pending}
    </Link>
  );
}
