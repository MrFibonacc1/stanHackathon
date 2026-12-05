import type { Metadata } from 'next';
import { BrandSetup } from '@/components/account/BrandSetup';

export const metadata: Metadata = { title: 'Set up your business' };

export default function Page() {
  return <BrandSetup />;
}
