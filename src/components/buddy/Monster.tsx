'use client';

import { useId, type CSSProperties } from 'react';
import type { MonsterLook } from './look';

/**
 * Momo, the Stan Campaigns monster: a soft dome with horns, big sparkly eyes and a wavy hem.
 * Shaded with gradients so it reads as a little 3D toy. `color` is any CSS colour (vars work).
 * `look` moves the pupils (-1..1 on each axis).
 */
export function Monster({ color: colorProp, size = 120, look = { x: 0, y: 0 }, blink = false, wave = false, className, style, me, level = 0 }: {
  color?: string;
  /** Your own monster's horns, eyes, pattern and accessories. */
  me?: MonsterLook;
  /** 1..5: higher levels glow and sparkle. 0 draws no glow. */
  level?: number;
  size?: number;
  look?: { x: number; y: number };
  blink?: boolean;
  wave?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const id = useId().replace(/:/g, '');
  const color = colorProp ?? me?.color ?? 'var(--accent)';
  const horns = me?.horns ?? 'classic';
  const eyes = me?.eyes ?? 'round';
  const pattern = me?.pattern ?? 'spots';
  const wear = me?.wear ?? {};
  const BODY = 'M32 160C32 92 60 46 100 46s68 46 68 114v8q-8 8-16 0q-8 10-18 2v16q0 6-6 6h-12q-6 0-6-6v-12q-6 4-12 0v12q0 6-6 6H76q-6 0-6-6v-16q-12 8-20-2q-8 8-18 0z';
  const mix = (pct: number, other: string) => `color-mix(in oklab, ${color} ${pct}%, ${other})`;
  const px = look.x * 4.5;
  const py = look.y * 3.5;
  const star = (cx: number, cy: number, r: number) => {
    const pts = Array.from({ length: 10 }, (_, i) => {
      const a = (Math.PI / 5) * i - Math.PI / 2;
      const rr = i % 2 ? r * 0.45 : r;
      return `${cx + rr * Math.cos(a)},${cy + rr * Math.sin(a)}`;
    });
    return <polygon points={pts.join(' ')} />;
  };
  const sleepy = eyes === 'sleepy';
  const eye = (cx: number) => (
    <g>
      <ellipse cx={cx} cy="98" rx="21" ry={blink ? 2.5 : sleepy ? 13 : 22} fill="#fff" style={{ transition: 'ry 90ms ease' }} />
      {!blink && (
        <g transform={`translate(${px} ${sleepy ? py * 0.4 + 3 : py})`} style={{ transition: 'transform 120ms ease-out' }}>
          {eyes === 'star' ? (
            <g fill={`url(#${id}-iris)`}>{star(cx, 99, 17)}</g>
          ) : (
            <>
              <circle cx={cx} cy="99" r={sleepy ? 11 : 16.5} fill={`url(#${id}-iris)`} />
              <circle cx={cx} cy="99" r={sleepy ? 8 : 12.5} fill="#15121f" />
              {!sleepy && <path transform={`translate(${cx - 4} ${95})`} d="M0-6.5l1.7 4.8L6.5 0 1.7 1.7 0 6.5-1.7 1.7-6.5 0-1.7-1.7z" fill="#fff" />}
            </>
          )}
          <circle cx={cx + 5.5} cy={sleepy ? 101 : 104} r="2.2" fill="#fff" />
        </g>
      )}
      {sleepy && !blink && <path d={`M${cx - 22} 92q22-8 44 0`} stroke="#15121f" strokeWidth="3" strokeLinecap="round" opacity=".7" />}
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
        <filter id={`${id}-aura`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="12" /></filter>
        <clipPath id={`${id}-clip`}><path d={BODY} /></clipPath>
        <linearGradient id={`${id}-gold`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#FFE07A" /><stop offset="100%" stopColor="#E0A018" /></linearGradient>
      </defs>

      {/* strength: higher levels glow brighter (level 5 glows gold) */}
      {level >= 2 && (
        <ellipse cx="100" cy="118" rx={56 + level * 6} ry={60 + level * 6} fill={level >= 5 ? '#FFD24A' : color} opacity={0.12 + level * 0.06} filter={`url(#${id}-aura)`} />
      )}

      {/* ground shadow */}
      <ellipse cx="100" cy="195" rx="56" ry="5" fill="#000" opacity=".18" filter={`url(#${id}-soft)`} />

      {horns === 'classic' && (
        <g>
          <path d="M60 76C36 66 26 38 40 10c3 24 18 40 44 46z" fill={`url(#${id}-horn)`} />
          <path d="M140 76c24-10 34-38 20-66-3 24-18 40-44 46z" fill={`url(#${id}-horn)`} />
          <path d="M36 30l12 5M39 44l13 4M47 57l12 1M164 30l-12 5M161 44l-13 4M153 57l-12 1" stroke="#2e2690" strokeWidth="2.4" strokeLinecap="round" opacity=".5" />
          <path d="M44 18c-2 10 0 20 6 28M156 18c2 10 0 20-6 28" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" opacity=".35" />
        </g>
      )}
      {horns === 'antenna' && (
        <g>
          <path d="M86 52C82 38 74 26 66 18M114 52c4-14 12-26 20-34" stroke={`url(#${id}-horn)`} strokeWidth="5" strokeLinecap="round" />
          <circle cx="64" cy="15" r="9" fill={`url(#${id}-horn)`} /><circle cx="136" cy="15" r="9" fill={`url(#${id}-horn)`} />
          <circle cx="61" cy="12" r="3" fill="#fff" opacity=".6" /><circle cx="133" cy="12" r="3" fill="#fff" opacity=".6" />
        </g>
      )}
      {horns === 'bunny' && (
        <g>
          <ellipse cx="72" cy="30" rx="13" ry="30" transform="rotate(-14 72 30)" fill={`url(#${id}-body)`} />
          <ellipse cx="128" cy="30" rx="13" ry="30" transform="rotate(14 128 30)" fill={`url(#${id}-body)`} />
          <ellipse cx="72" cy="32" rx="6" ry="20" transform="rotate(-14 72 32)" fill="#ffb199" opacity=".8" />
          <ellipse cx="128" cy="32" rx="6" ry="20" transform="rotate(14 128 32)" fill="#ffb199" opacity=".8" />
        </g>
      )}

      {/* arm, only while waving */}
      {wave && (
        <g style={{ transformOrigin: '160px 124px', animation: 'momo-wave 1.2s ease-in-out infinite' }}>
          <path d="M160 124c14-6 22-20 20-34" stroke={color} strokeWidth="14" strokeLinecap="round" />
          <path d="M160 124c14-6 22-20 20-34" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".2" />
        </g>
      )}

      {/* body: dome, wavy hem, two little legs */}
      <path d={BODY} fill={`url(#${id}-body)`} />
      {pattern === 'spots' && (
        <g>
          <circle cx="78" cy="62" r="7" fill={`url(#${id}-spot)`} opacity=".8" />
          <circle cx="96" cy="56" r="4.5" fill={`url(#${id}-spot)`} opacity=".8" />
          <circle cx="128" cy="64" r="9" fill={`url(#${id}-spot)`} opacity=".8" />
          <circle cx="44" cy="138" r="8" fill={`url(#${id}-spot)`} opacity=".7" />
          <circle cx="157" cy="140" r="7" fill={`url(#${id}-spot)`} opacity=".7" />
        </g>
      )}
      {pattern === 'stripes' && (
        <g clipPath={`url(#${id}-clip)`} stroke={`url(#${id}-spot)`} strokeWidth="9" strokeLinecap="round" opacity=".55">
          <path d="M40 72q60-22 120 0" /><path d="M30 150q70 18 140 0" /><path d="M28 172q72 14 144 0" />
        </g>
      )}
      {/* glossy highlight */}
      <ellipse cx="72" cy="78" rx="26" ry="14" fill="#fff" opacity=".35" transform="rotate(-25 72 78)" filter={`url(#${id}-soft)`} />

      {/* face */}
      {eye(76)}
      {eye(124)}
      <ellipse cx="62" cy="128" rx="11" ry="5.5" fill="#ffb199" opacity=".75" />
      <ellipse cx="138" cy="128" rx="11" ry="5.5" fill="#ffb199" opacity=".75" />
      <path d="M92 128c4 6 12 6 16 0" stroke="#15121f" strokeWidth="3.5" strokeLinecap="round" />

      {/* accessories */}
      {wear.neck === 'bowtie' && (
        <g><path d="M100 152l-20-11v22zM100 152l20-11v22z" fill="#F0525A" /><circle cx="100" cy="152" r="5" fill="#C23A44" /></g>
      )}
      {wear.neck === 'scarf' && (
        <g clipPath={`url(#${id}-clip)`}>
          <path d="M30 142q70 18 140 0v16q-70 18-140 0z" fill="#F5C030" />
          <path d="M30 142q70 18 140 0" stroke="#E0A018" strokeWidth="2" />
          <path d="M40 147v14M60 151v14M80 153v14M100 154v14M120 153v14M140 151v14M160 147v14" stroke="#F0525A" strokeWidth="4" opacity=".55" />
        </g>
      )}
      {wear.neck === 'scarf' && <path d="M126 152l8 30h14l-6-32z" fill="#F5C030" />}
      {wear.neck === 'medal' && (
        <g><path d="M86 138l14 22 14-22" stroke="#4DA3FF" strokeWidth="7" strokeLinejoin="round" /><circle cx="100" cy="166" r="11" fill={`url(#${id}-gold)`} /><g fill="#fff" opacity=".85">{star(100, 166, 6)}</g></g>
      )}
      {wear.face === 'glasses' && (
        <g stroke="#2B2B3A" strokeWidth="4.5" fill="#fff" fillOpacity=".08"><circle cx="76" cy="98" r="25" /><circle cx="124" cy="98" r="25" /><path d="M51 94l-16-6M149 94l16-6" /></g>
      )}
      {wear.face === 'shades' && (
        <g>
          <path d="M48 84h56v14q0 18-28 18t-28-18zM96 84h56v14q0 18-28 18t-28-18z" fill="#15121f" />
          <path d="M44 84h112" stroke="#15121f" strokeWidth="5" strokeLinecap="round" />
          <path d="M58 92l14 14M106 92l14 14" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".35" />
        </g>
      )}
      {wear.face === 'monocle' && (
        <g><circle cx="124" cy="98" r="25" stroke={`url(#${id}-gold)`} strokeWidth="5" fill="#fff" fillOpacity=".08" /><path d="M146 110q12 30-4 52" stroke="#E0A018" strokeWidth="2" strokeDasharray="3 3" /></g>
      )}
      {wear.hat === 'cap' && (
        <g><path d="M62 56q38-40 76 0z" fill="#F0525A" /><path d="M120 54q30-4 42 6-20 4-42 0z" fill="#C23A44" /><circle cx="100" cy="24" r="4" fill="#C23A44" /></g>
      )}
      {wear.hat === 'beanie' && (
        <g><path d="M60 58q-2-40 40-40t40 40z" fill="#9B6BFF" /><rect x="56" y="50" width="88" height="14" rx="7" fill="#7A4FE0" /><circle cx="100" cy="14" r="10" fill="#fff" /></g>
      )}
      {wear.hat === 'headphones' && (
        <g><path d="M40 104C36 50 64 30 100 30s64 20 60 74" stroke="#2B2B3A" strokeWidth="9" strokeLinecap="round" /><rect x="24" y="88" width="22" height="36" rx="10" fill="#F0525A" /><rect x="154" y="88" width="22" height="36" rx="10" fill="#F0525A" /></g>
      )}
      {wear.hat === 'party' && (
        <g><path d="M80 54l22-50 22 50z" fill="#34C77B" /><path d="M86 40l26-8M92 26l16-5" stroke="#F5C030" strokeWidth="5" strokeLinecap="round" /><circle cx="102" cy="5" r="7" fill="#F06BB4" /></g>
      )}
      {wear.hat === 'crown' && (
        <g><path d="M66 56l-4-34 20 16 18-26 18 26 20-16-4 34z" fill={`url(#${id}-gold)`} stroke="#C98A10" strokeWidth="2" strokeLinejoin="round" /><circle cx="100" cy="42" r="5" fill="#F0525A" /><circle cx="78" cy="46" r="3.5" fill="#4DA3FF" /><circle cx="122" cy="46" r="3.5" fill="#34C77B" /></g>
      )}

      {/* sparkles from level 4 */}
      {level >= 4 && (
        <g fill={level >= 5 ? '#FFD24A' : '#fff'} opacity=".9">
          {star(26, 60, 6)}{star(178, 72, 5)}{star(172, 170, 4)}{star(22, 160, 4)}
        </g>
      )}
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
