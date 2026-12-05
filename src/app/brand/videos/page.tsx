import type { Metadata } from 'next';
import { BrandVideos } from '@/components/brand/BrandLists';

export const metadata: Metadata = { title: 'Videos', description: 'Every video creators added for your campaigns.' };

export default function Page() {
  return <BrandVideos />;
}
