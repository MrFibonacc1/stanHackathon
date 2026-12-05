import type { Metadata } from 'next';
import { BrandTrending } from '@/components/brand/BrandTrending';

export const metadata: Metadata = { title: 'Trending', description: 'Short videos taking off in your niche.' };

export default function Page() {
  return <BrandTrending />;
}
