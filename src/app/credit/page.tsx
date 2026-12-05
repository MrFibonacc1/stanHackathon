import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CampaignsFallback } from '@/components/campaigns/CampaignBoard';
import { CreditPage } from '@/components/credit/CreditPage';

export const metadata: Metadata = {
  title: 'Stan credit',
  description: 'Your Stan credit score: every factor, its history, and how to raise it.',
};

export default function CreditRoute() {
  // The client page reads ?person= and ?viewer=, so it renders inside Suspense.
  return (
    <Suspense fallback={<CampaignsFallback bare />}>
      <CreditPage />
    </Suspense>
  );
}
