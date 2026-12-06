import type { Metadata } from 'next';
import { Suspense } from 'react';
import { VideoDetailView } from '@/components/viral/VideoDetailView';

export const metadata: Metadata = { title: 'Trending video', description: 'How one trending video grew, and why it went viral.' };

/** The trending video page inside the brand app, so brands stay in their own account. */
export default function BrandViralVideoPage() {
  return (
    <Suspense fallback={null}>
      <VideoDetailView brand />
    </Suspense>
  );
}
