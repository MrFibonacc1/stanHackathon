import type { Metadata } from 'next';
import { NewCampaignPage } from '@/components/brand/NewCampaignPage';

export const metadata: Metadata = { title: 'New campaign' };

export default function Page() {
  return <NewCampaignPage />;
}
