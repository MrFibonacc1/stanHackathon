import type { Metadata } from 'next';
import { Suspense } from 'react';
import { RoadmapFallback, RoadmapView } from '@/components/roadmap/RoadmapView';

export const metadata: Metadata = {
  title: 'Roadmap',
  description: 'A week-by-week plan to reach someone out of reach, through real people and content.',
};

export default function RoadmapPage() {
  // The view reads ?target= and ?viewer= (useSearchParams), so it needs a Suspense boundary to prerender a shell.
  return (
    <Suspense fallback={<RoadmapFallback />}>
      <RoadmapView />
    </Suspense>
  );
}
