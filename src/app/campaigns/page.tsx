import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CampaignBoard, CampaignsFallback } from '@/components/campaigns/CampaignBoard';

export const metadata: Metadata = {
  title: 'Campaigns · Weft',
  description: 'Paid content campaigns, matched with a collaborator who is one friend away.',
};

export default function CampaignsPage() {
  // The board reads ?viewer= (useSearchParams), so it needs a Suspense boundary to prerender a shell.
  return (
    <Suspense fallback={<CampaignsFallback />}>
      <CampaignBoard />
    </Suspense>
  );
}
