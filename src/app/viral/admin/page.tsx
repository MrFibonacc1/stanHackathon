import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ViralFallback } from '@/components/viral/ViralFeedView';
import { AdminView } from '@/components/viral/AdminView';

export const metadata: Metadata = {
  title: 'Trending collectors',
  description: 'Status, limits and manual runs for the trending video collectors.',
  robots: { index: false },
};

export default function ViralAdminPage() {
  return (
    <Suspense fallback={<ViralFallback />}>
      <AdminView />
    </Suspense>
  );
}
