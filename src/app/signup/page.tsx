import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthForm } from '@/components/account/AuthForm';
import { Loading, OnboardingShell } from '@/components/account/OnboardingShell';

export const metadata: Metadata = { title: 'Create account' };

export default function Page() {
  return (
    <OnboardingShell>
      <Suspense fallback={<Loading />}>
        <AuthForm mode="signup" />
      </Suspense>
    </OnboardingShell>
  );
}
