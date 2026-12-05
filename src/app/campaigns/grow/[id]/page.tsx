import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CampaignsFallback } from '@/components/campaigns/CampaignBoard';
import { GrowthPage } from '@/components/campaigns/GrowthPage';

export const metadata: Metadata = {
  title: 'Growth campaign',
  description: 'The creators who fit you best, how you reach them, and ideas you can film together.',
};

export default function GrowthCampaignPage() {
  // The client page reads the route param and ?viewer=, both request data, so it renders inside Suspense.
  return (
    <Suspense fallback={<CampaignsFallback bare />}>
      <GrowthPage />
    </Suspense>
  );
}
