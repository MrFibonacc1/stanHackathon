import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BrandOnboarding } from '@/components/brand/BrandOnboarding';

export const metadata: Metadata = {
  title: 'For brands',
  description: 'Tell Stan Campaigns about your business, see product features that could go viral, and fund a creator campaign.',
};

export default function BrandPage() {
  // The onboarding reads ?step= (useSearchParams), so it needs a Suspense boundary to prerender.
  return (
    <Suspense fallback={null}>
      <BrandOnboarding />
    </Suspense>
  );
}
