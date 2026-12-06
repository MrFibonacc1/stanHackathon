'use client';

import { createContext, useContext, type ReactNode } from 'react';

/** Which app the page is inside: the creator app or the brand app. Links use it to stay in the same app. */
export type ShellKind = 'creator' | 'brand';
const Ctx = createContext<ShellKind>('creator');

export function ShellKindProvider({ kind, children }: { kind: ShellKind; children: ReactNode }) {
  return <Ctx.Provider value={kind}>{children}</Ctx.Provider>;
}

export function useShellKind(): ShellKind {
  return useContext(Ctx);
}

/** A trending video's page, in the app you are in. */
export function videoPath(kind: ShellKind, id: string): string {
  return kind === 'brand' ? `/brand/viral/v/${encodeURIComponent(id)}` : `/viral/v/${encodeURIComponent(id)}`;
}

/** A campaign as creators see it, in the app you are in (brands get a read-only view). */
export function campaignPath(kind: ShellKind, id: string): string {
  return kind === 'brand' ? `/brand/campaigns/${encodeURIComponent(id)}/view` : `/campaigns/${encodeURIComponent(id)}`;
}
