import type { Metadata } from 'next';
import { BrandSettings } from '@/components/brand/BrandSettings';

export const metadata: Metadata = { title: 'Brand settings' };

export default function Page() {
  return <BrandSettings />;
}
