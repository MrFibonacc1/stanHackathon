import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AppShell } from '@/components/shell';
import { Explorer, ExplorerFallback } from '@/components/explorer/Explorer';

export const metadata: Metadata = {
  title: 'Your web',
  description: 'Your people as a 3D web: who you can reach, and through whom.',
};

export default function ExplorePage() {
  // Explorer reads the URL (useSearchParams), so it needs a Suspense boundary to prerender a shell.
  return (
    <AppShell active="web" fullBleed title="Your web">
      <Suspense fallback={<ExplorerFallback />}>
        <Explorer />
      </Suspense>
    </AppShell>
  );
}
