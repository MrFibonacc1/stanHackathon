import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ViralFallback } from '@/components/viral/ViralFeedView';
import { VideoDetailView } from '@/components/viral/VideoDetailView';

export const metadata: Metadata = {
  title: 'Trending video',
  description: 'How one trending video grew, and why it scores the way it does.',
};

export default function ViralVideoPage() {
  // The client view reads the route param, which is request data, so it renders inside Suspense.
  return (
    <Suspense fallback={<ViralFallback bare />}>
      <VideoDetailView />
    </Suspense>
  );
}
