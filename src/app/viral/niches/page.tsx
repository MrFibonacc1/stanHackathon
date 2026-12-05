import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ViralFallback } from '@/components/viral/ViralFeedView';
import { NichesView } from '@/components/viral/NichesView';

export const metadata: Metadata = {
  title: 'Trending by niche',
  description: 'The strongest short videos in each niche this week.',
};

export default function ViralNichesPage() {
  return (
    <Suspense fallback={<ViralFallback />}>
      <NichesView />
    </Suspense>
  );
}
