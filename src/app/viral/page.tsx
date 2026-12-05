import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ViralFallback, ViralFeedView } from '@/components/viral/ViralFeedView';

export const metadata: Metadata = {
  title: 'Trending',
  description: 'Short videos taking off right now on YouTube, TikTok and Instagram, by niche.',
};

export default function ViralPage() {
  // The feed keeps its filters in the URL (useSearchParams), so it needs a Suspense boundary to prerender a shell.
  return (
    <Suspense fallback={<ViralFallback />}>
      <ViralFeedView />
    </Suspense>
  );
}
