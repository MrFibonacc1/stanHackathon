import { redirect } from 'next/navigation';

/** `/campaigns/grow` opens the growth form on the discover page. */
export default async function GrowStart({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = (await searchParams).viewer;
  const v = typeof viewer === 'string' && viewer ? `&viewer=${encodeURIComponent(viewer)}` : '';
  redirect(`/campaigns?grow=1${v}`);
}
