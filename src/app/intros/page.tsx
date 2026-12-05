import type { Metadata } from 'next';
import { Suspense } from 'react';
import { IntrosFallback, IntrosPage } from '@/components/intros/IntrosPage';

export const metadata: Metadata = {
  title: 'Intros',
  description: 'Warm intro requests through people you both know: what you sent, what waits on you, and who vouched.',
};

export default function IntrosRoute() {
  // The page reads ?viewer= (useSearchParams), so it renders inside Suspense.
  return (
    <Suspense fallback={<IntrosFallback />}>
      <IntrosPage />
    </Suspense>
  );
}
