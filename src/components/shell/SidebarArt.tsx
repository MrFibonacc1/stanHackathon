'use client';

/**
 * Soft background art behind the sidebar, matching the side the person chose at sign-up
 * (the same street-art photos as the creator / business cards). It fades into the theme colour
 * so the nav stays readable in light and dark.
 */
const ART = {
  creator: 'https://images.unsplash.com/photo-1780415472356-798e9f585fe9?w=480&h=1200&fit=crop&auto=format&q=70',
  business: 'https://images.unsplash.com/photo-1588534876452-40665fb90ad5?w=480&h=1200&fit=crop&auto=format&q=70',
} as const;

export function SidebarArt({ kind }: { kind: keyof typeof ART }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={ART[kind]} alt="" loading="lazy" className="size-full object-cover opacity-[0.5] saturate-[1.2] dark:opacity-[0.55]" />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,color-mix(in_oklab,var(--bg)_25%,transparent)_0%,color-mix(in_oklab,var(--bg)_50%,transparent)_40%,color-mix(in_oklab,var(--bg)_78%,transparent)_75%,var(--bg)_100%)]" />
    </div>
  );
}
