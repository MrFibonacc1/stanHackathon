import type { Metadata } from 'next';
import { Suspense } from 'react';
import { MonsterStudio } from '@/components/buddy/MonsterStudio';

export const metadata: Metadata = { title: 'Your monster' };

export default function Page() {
  return (
    <Suspense>
      <MonsterStudio />
    </Suspense>
  );
}
