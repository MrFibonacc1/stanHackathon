import type { Metadata } from 'next';
import { BrandDashboard } from '@/components/brand/BrandDashboard';

export const metadata: Metadata = {
  title: 'Brand dashboard',
  description: 'Your campaigns, committed budget and the creators who joined.',
};

export default function BrandDashboardPage() {
  return <BrandDashboard />;
}
