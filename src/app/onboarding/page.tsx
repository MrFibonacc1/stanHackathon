import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Loading, OnboardingShell } from '@/components/account/OnboardingShell';
import { RoleChoice } from '@/components/account/RoleChoice';

export const metadata: Metadata = { title: 'Get set up' };

export default function Page() {
  return (
    <OnboardingShell wide>
      <Suspense fallback={<Loading />}>
        <RoleChoice />
      </Suspense>
    </OnboardingShell>
  );
}
