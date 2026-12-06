'use client';

import Link from 'next/link';
import { useAccount } from '@/components/account/useAccount';

/** A business account that lands on a creator page gets a way straight back to its own app. */
export function BrandReturnBar() {
  const acc = useAccount();
  if (acc.state !== 'ready' || acc.account.role !== 'advertiser') return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-accent/8 px-4 py-2 text-[13px] md:px-6 min-[900px]:px-10">
      <span className="text-muted">You’re looking at the creator side.</span>
      <Link href="/brand/dashboard" className="font-medium text-accent hover:underline">Back to your brand →</Link>
    </div>
  );
}
