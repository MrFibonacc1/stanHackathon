import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { CampaignsFallback } from '@/components/campaigns/CampaignBoard';

type Search = Promise<Record<string, string | string[] | undefined>>;

/** Reads ?viewer= (request data), so it runs inside Suspense and redirects to the growth form. */
async function RedirectToGrowForm({ searchParams }: { searchParams: Search }): Promise<never> {
  const viewer = (await searchParams).viewer;
  const v = typeof viewer === 'string' && viewer ? `&viewer=${encodeURIComponent(viewer)}` : '';
  redirect(`/campaigns?grow=1${v}`);
}

/** `/campaigns/grow` opens the growth form on the discover page. */
export default function GrowStart({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<CampaignsFallback />}>
      <RedirectToGrowForm searchParams={searchParams} />
    </Suspense>
  );
}
