import type { Metadata } from 'next';
import { Suspense } from 'react';
import { MatchesBoard, MatchesFallback } from '@/components/matches/MatchesBoard';

export const metadata: Metadata = {
  title: 'People you should meet',
  description: 'People who share your school, work, interests and follows across LinkedIn and Instagram, and the friend who can introduce you.',
};

export default function MatchesPage() {
  // The board reads ?viewer= (useSearchParams), so it needs a Suspense boundary to prerender a shell.
  return (
    <Suspense fallback={<MatchesFallback />}>
      <MatchesBoard />
    </Suspense>
  );
}
