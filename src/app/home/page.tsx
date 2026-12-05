import type { Metadata } from 'next';
import { Suspense } from 'react';
import { HomeFallback, HomePage } from '@/components/home/HomePage';

export const metadata: Metadata = {
  title: 'Dashboard',
  description: 'Your views, estimated earnings, Stan credit, intros and campaigns in one place.',
};

export default function HomeRoute() {
  // The page reads ?viewer= (useSearchParams), so it renders inside Suspense.
  return (
    <Suspense fallback={<HomeFallback />}>
      <HomePage />
    </Suspense>
  );
}
