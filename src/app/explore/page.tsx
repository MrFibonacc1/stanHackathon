import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Explorer, ExplorerFallback } from '@/components/explorer/Explorer';

export const metadata: Metadata = {
  title: 'Explore your web · Weft',
  description: 'Your people as a 3D web: who you can reach, and through whom.',
};

export default function ExplorePage() {
  // Explorer reads the URL (useSearchParams), so it needs a Suspense boundary to prerender a shell.
  return (
    <Suspense fallback={<ExplorerFallback />}>
      <Explorer />
    </Suspense>
  );
}
