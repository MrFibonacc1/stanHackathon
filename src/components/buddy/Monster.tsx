'use client';

import { useId, type CSSProperties } from 'react';

/**
 * Momo, the Stan Campaigns monster: a soft dome with horns, big sparkly eyes and a wavy hem.
 * Shaded with gradients so it reads as a little 3D toy. `color` is any CSS colour (vars work).
 * `look` moves the pupils (-1..1 on each axis).
 */
export function Monster({ color = 'var(--accent)', size = 120, look = { x: 0, y: 0 }, blink = false, wave = false, className, style }: {
  color?: string;
  size?: number;
  look?: { x: number; y: number };
  blink?: boolean;
  wave?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const id = useId().replace(/:/g, '');
  const mix = (pct: number, other: string) => `color-mix(in oklab, ${color} ${pct}%, ${other})`;
  const px = look.x * 4.5;
  const py = look.y * 3.5;
  const eye = (cx: number) => (
    <g>
      <ellipse cx={cx} cy="98" rx="21" ry={blink ? 2.5 : 22} fill="#fff" style={{ transition: 'ry 90ms ease' }} />
      {!blink && (
        <g transform={`translate(${px} ${py})`} style={{ transition: 'transform 120ms ease-out' }}>
          <circle cx={cx} cy="99" r="16.5" fill={`url(#${id}-iris)`} />
          <circle cx={cx} cy="99" r="12.5" fill="#15121f" />
          <path transform={`translate(${cx - 4} ${95})`} d="M0-6.5l1.7 4.8L6.5 0 1.7 1.7 0 6.5-1.7 1.7-6.5 0-1.7-1.7z" fill="#fff" />
          <circle cx={cx + 5.5} cy="104" r="2.2" fill="#fff" />
        </g>
      )}
    </g>
  );
  return (
    <svg viewBox="0 0 200 200" width={size} height={size} className={className} style={style} aria-hidden fill="none">
      <defs>
        <radialGradient id={`${id}-body`} cx="38%" cy="30%" r="80%">
          <stop offset="0%" style={{ stopColor: mix(55, 'white') }} />
          <stop offset="45%" style={{ stopColor: color }} />
          <stop offset="100%" style={{ stopColor: mix(70, '#1b1030') }} />
        </radialGradient>
        <linearGradient id={`${id}-horn`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#8f8cff" />
          <stop offset="100%" stopColor="#4b3fb8" />
        </linearGradient>
        <radialGradient id={`${id}-iris`} cx="40%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#bdf3ff" />
          <stop offset="100%" stopColor="#2fb3d8" />
        </radialGradient>
        <radialGradient id={`${id}-spot`} cx="40%" cy="35%" r="70%">
          <stop offset="0%" style={{ stopColor: mix(75, '#3a0f3a') }} />
          <stop offset="100%" style={{ stopColor: mix(55, '#2a0a2a') }} />
        </radialGradient>
        <filter id={`${id}-soft`} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5" /></filter>
      </defs>

      {/* ground shadow */}
      <ellipse cx="100" cy="195" rx="56" ry="5" fill="#000" opacity=".18" filter={`url(#${id}-soft)`} />

      {/* horns: thick crescents curving up and out */}
      <path d="M60 76C36 66 26 38 40 10c3 24 18 40 44 46z" fill={`url(#${id}-horn)`} />
      <path d="M140 76c24-10 34-38 20-66-3 24-18 40-44 46z" fill={`url(#${id}-horn)`} />
      <path d="M36 30l12 5M39 44l13 4M47 57l12 1M164 30l-12 5M161 44l-13 4M153 57l-12 1" stroke="#2e2690" strokeWidth="2.4" strokeLinecap="round" opacity=".5" />
      <path d="M44 18c-2 10 0 20 6 28M156 18c2 10 0 20-6 28" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" opacity=".35" />

      {/* arm, only while waving */}
      {wave && (
        <g style={{ transformOrigin: '160px 124px', animation: 'momo-wave 1.2s ease-in-out infinite' }}>
          <path d="M160 124c14-6 22-20 20-34" stroke={color} strokeWidth="14" strokeLinecap="round" />
          <path d="M160 124c14-6 22-20 20-34" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".2" />
        </g>
      )}

      {/* body: dome, wavy hem, two little legs */}
      <path
        d="M32 160C32 92 60 46 100 46s68 46 68 114v8q-8 8-16 0q-8 10-18 2v16q0 6-6 6h-12q-6 0-6-6v-12q-6 4-12 0v12q0 6-6 6H76q-6 0-6-6v-16q-12 8-20-2q-8 8-18 0z"
        fill={`url(#${id}-body)`}
      />
      {/* spots */}
      <circle cx="78" cy="62" r="7" fill={`url(#${id}-spot)`} opacity=".8" />
      <circle cx="96" cy="56" r="4.5" fill={`url(#${id}-spot)`} opacity=".8" />
      <circle cx="128" cy="64" r="9" fill={`url(#${id}-spot)`} opacity=".8" />
      <circle cx="44" cy="138" r="8" fill={`url(#${id}-spot)`} opacity=".7" />
      <circle cx="157" cy="140" r="7" fill={`url(#${id}-spot)`} opacity=".7" />
      {/* glossy highlight */}
      <ellipse cx="72" cy="78" rx="26" ry="14" fill="#fff" opacity=".35" transform="rotate(-25 72 78)" filter={`url(#${id}-soft)`} />

      {/* face */}
      {eye(76)}
      {eye(124)}
      <ellipse cx="62" cy="128" rx="11" ry="5.5" fill="#ffb199" opacity=".75" />
      <ellipse cx="138" cy="128" rx="11" ry="5.5" fill="#ffb199" opacity=".75" />
      <path d="M92 128c4 6 12 6 16 0" stroke="#15121f" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

/** Colour choices: "page" follows the app accent; the rest are bright fixed colours. */
export const MONSTER_COLORS: { id: string; label: string; value: string }[] = [
  { id: 'page', label: 'Match the page', value: 'var(--accent)' },
  { id: 'pink', label: 'Pink', value: '#F06BB4' },
  { id: 'blue', label: 'Blue', value: '#4DA3FF' },
  { id: 'green', label: 'Green', value: '#34C77B' },
  { id: 'purple', label: 'Purple', value: '#9B6BFF' },
  { id: 'orange', label: 'Orange', value: '#FF8A3D' },
];
