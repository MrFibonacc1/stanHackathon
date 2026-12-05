import type { Metadata } from 'next';
import { CreatorOnboarding } from '@/components/account/CreatorOnboarding';

export const metadata: Metadata = { title: 'Set up your creator profile' };

export default function Page() {
  return <CreatorOnboarding />;
}
