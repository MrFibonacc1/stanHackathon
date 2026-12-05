import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CampaignsFallback } from '@/components/campaigns/CampaignBoard';
import { CampaignPage } from '@/components/campaigns/CampaignPage';

export const metadata: Metadata = {
  title: 'Campaign · Weft',
  description: 'Your matches for this campaign: who fits, and the friend who can introduce you.',
};

export default function CampaignDetailPage() {
  // The client page reads the route param and ?viewer=, both request data, so it renders inside Suspense.
  return (
    <Suspense fallback={<CampaignsFallback />}>
      <CampaignPage />
    </Suspense>
  );
}
