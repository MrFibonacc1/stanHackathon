import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BrandCampaignDetail } from '@/components/brand/BrandCampaigns';

export const metadata: Metadata = { title: 'Campaign', description: 'Views, creators, videos and teams for one campaign.' };

export default function Page() {
  // The client page reads the route param (request data), so it renders inside Suspense.
  return (
    <Suspense fallback={null}>
      <BrandCampaignDetail />
    </Suspense>
  );
}
