import type { Metadata } from 'next';
import { BrandCampaigns } from '@/components/brand/BrandCampaigns';

export const metadata: Metadata = { title: 'Campaigns', description: 'Budget, creators and views for each of your campaigns.' };

export default function Page() {
  return <BrandCampaigns />;
}
