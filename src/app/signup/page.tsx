import type { Metadata } from 'next';
import { Landing } from '@/components/landing/Landing';
import { AuthOverlay } from '@/components/account/AuthOverlay';

export const metadata: Metadata = { title: 'Create account' };

/** The home page with the Create account card open over it. */
export default function Page() {
  return (
    <>
      <Landing />
      <AuthOverlay mode="signup" />
    </>
  );
}
