import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthForm } from '@/components/account/AuthForm';
import { Loading, OnboardingShell } from '@/components/account/OnboardingShell';
import { SignedInRedirect } from '@/components/account/SignedInRedirect';

export const metadata: Metadata = { title: 'Sign in' };

export default function Page() {
  return (
    <OnboardingShell>
      <SignedInRedirect />
      <Suspense fallback={<Loading />}>
        <AuthForm mode="login" />
      </Suspense>
    </OnboardingShell>
  );
}
