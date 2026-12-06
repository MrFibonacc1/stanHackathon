import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CampaignPage } from '@/components/campaigns/CampaignPage';

export const metadata: Metadata = { title: 'Campaign', description: 'A campaign as creators see it.' };

/** Any campaign as creators see it, read-only inside the brand app (brands stay in their own account). */
export default function BrandCampaignViewPage() {
  return (
    <Suspense fallback={null}>
      <CampaignPage brand />
    </Suspense>
  );
}
