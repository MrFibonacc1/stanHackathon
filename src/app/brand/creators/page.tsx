import type { Metadata } from 'next';
import { BrandCreators } from '@/components/brand/BrandLists';

export const metadata: Metadata = { title: 'Creators', description: 'Everyone working on your campaigns.' };

export default function Page() {
  return <BrandCreators />;
}
