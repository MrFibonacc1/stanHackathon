'use client';

import { useId, type ReactNode } from 'react';
import type { AnimalBuild, AnimalSpecies, PersonalAnimal } from '@/lib/animal';

/**
 * A person's animal, drawn as a round avatar. 16 species; the build stretches it (small, tall,
 * strong, round), so two foxes do not look the same. Simple shapes so it stays crisp at 18px.
 */
const D = '#2B2233';

function Eyes({ y = 34, gap = 7, r = 3.2 }: { y?: number; gap?: number; r?: number }) {
  return (
    <g>
      {[32 - gap, 32 + gap].map((x) => (
        <g key={x}>
          <circle cx={x} cy={y} r={r} fill="#fff" />
          <circle cx={x + 0.4} cy={y + 0.4} r={r * 0.58} fill={D} />
          <circle cx={x + 1.1} cy={y - 0.6} r={r * 0.22} fill="#fff" />
        </g>
      ))}
    </g>
  );
}
const Cheeks = ({ y = 41, gap = 12 }: { y?: number; gap?: number }) => (
  <g fill="#FF9A9A" opacity=".45"><ellipse cx={32 - gap} cy={y} rx="3" ry="1.8" /><ellipse cx={32 + gap} cy={y} rx="3" ry="1.8" /></g>
);

function draw(s: AnimalSpecies, c: string, a: string): ReactNode {
  switch (s) {
    case 'fox':
      return (<g>
        <path d="M15 30L17 10l12 12zM49 30L47 10 35 22z" fill={c} /><path d="M18 24l1-9 6 6zM46 24l-1-9-6 6z" fill={a} />
        <path d="M12 32q4-14 20-14t20 14q-2 14-20 22Q14 46 12 32z" fill={c} />
        <path d="M20 40q12 4 24 0-4 10-12 14-8-4-12-14z" fill="#fff" />
        <Eyes y={33} gap={8} /><ellipse cx="32" cy="45" rx="2.4" ry="1.8" fill={D} />
      </g>);
    case 'wolf':
      return (<g>
        <path d="M14 30l2-20 11 10zM50 30l-2-20-11 10z" fill={c} /><path d="M17 23l1-8 5 5zM47 23l-1-8-5 5z" fill={a} />
        <path d="M12 34q2-16 20-16t20 16q-4 8-12 10l-8 10-8-10q-8-2-12-10z" fill={c} />
        <path d="M24 42q8-3 16 0l-8 11z" fill={a} />
        <path d="M21 30l5 2M43 30l-5 2" stroke={D} strokeWidth="1.6" strokeLinecap="round" />
        <Eyes y={35} gap={8} r={2.8} /><ellipse cx="32" cy="45" rx="2.4" ry="1.8" fill={D} />
      </g>);
    case 'cat':
      return (<g>
        <path d="M14 28l3-15 10 8zM50 28l-3-15-10 8z" fill={c} /><path d="M17 23l1-6 5 4zM47 23l-1-6-5 4z" fill={a} />
        <ellipse cx="32" cy="36" rx="19" ry="16" fill={c} />
        <Eyes y={34} gap={8} /><path d="M30 41h4l-2 2z" fill="#FF8FA3" />
        <path d="M32 43v2M32 45q-3 2-5 0M32 45q3 2 5 0" stroke={D} strokeWidth="1.2" fill="none" strokeLinecap="round" />
        <path d="M16 40l-6-1M16 43l-6 1M48 40l6-1M48 43l6 1" stroke={D} strokeWidth="1" strokeLinecap="round" opacity=".55" />
      </g>);
    case 'lion':
      return (<g>
        <g fill={c}>{Array.from({ length: 12 }, (_, i) => { const t = (i / 12) * Math.PI * 2; return <circle key={i} cx={32 + Math.cos(t) * 18} cy={36 + Math.sin(t) * 17} r="7.5" />; })}</g>
        <circle cx="32" cy="36" r="18" fill={c} />
        <circle cx="21" cy="24" r="4" fill={a} /><circle cx="43" cy="24" r="4" fill={a} />
        <ellipse cx="32" cy="37" rx="13" ry="13" fill={a} />
        <Eyes y={34} gap={6} r={2.8} />
        <path d="M29 41h6l-3 3z" fill={D} /><path d="M32 44v2M32 46q-3 2-5 0M32 46q3 2 5 0" stroke={D} strokeWidth="1.2" fill="none" strokeLinecap="round" />
      </g>);
    case 'bear':
      return (<g>
        <circle cx="17" cy="21" r="7" fill={c} /><circle cx="47" cy="21" r="7" fill={c} />
        <circle cx="17" cy="21" r="3.5" fill={a} /><circle cx="47" cy="21" r="3.5" fill={a} />
        <ellipse cx="32" cy="36" rx="19" ry="17" fill={c} />
        <ellipse cx="32" cy="43" rx="9" ry="7" fill={a} />
        <Eyes y={33} gap={8} r={2.8} /><ellipse cx="32" cy="40.5" rx="3" ry="2.2" fill={D} />
        <path d="M32 43v2M32 45q-2 2-4 0M32 45q2 2 4 0" stroke={D} strokeWidth="1.2" fill="none" strokeLinecap="round" />
      </g>);
    case 'rabbit':
      return (<g>
        <ellipse cx="24" cy="15" rx="5" ry="13" fill={c} transform="rotate(-10 24 15)" /><ellipse cx="40" cy="15" rx="5" ry="13" fill={c} transform="rotate(10 40 15)" />
        <ellipse cx="24" cy="16" rx="2.4" ry="9" fill={a} transform="rotate(-10 24 16)" /><ellipse cx="40" cy="16" rx="2.4" ry="9" fill={a} transform="rotate(10 40 16)" />
        <ellipse cx="32" cy="39" rx="17" ry="15" fill={c} />
        <Eyes y={37} gap={7} /><Cheeks y={43} gap={11} />
        <path d="M30 42h4l-2 2z" fill="#FF8FA3" /><rect x="29.6" y="45" width="4.8" height="4" rx="1" fill="#fff" stroke={D} strokeWidth=".6" />
      </g>);
    case 'beaver':
      return (<g>
        <ellipse cx="32" cy="58" rx="9" ry="5" fill={D} opacity=".35" />
        <circle cx="17" cy="24" r="4.5" fill={c} /><circle cx="47" cy="24" r="4.5" fill={c} />
        <ellipse cx="32" cy="37" rx="18" ry="17" fill={c} />
        <ellipse cx="32" cy="43" rx="10" ry="7" fill={a} />
        <Eyes y={32} gap={8} r={2.8} /><ellipse cx="32" cy="39.5" rx="3.2" ry="2.2" fill={D} />
        <rect x="28.5" y="44" width="3.3" height="6" rx=".8" fill="#fff" stroke={D} strokeWidth=".6" /><rect x="32.2" y="44" width="3.3" height="6" rx=".8" fill="#fff" stroke={D} strokeWidth=".6" />
      </g>);
    case 'owl':
      return (<g>
        <path d="M16 22l4-10 7 8zM48 22l-4-10-7 8z" fill={c} />
        <ellipse cx="32" cy="38" rx="18" ry="19" fill={c} />
        <ellipse cx="32" cy="46" rx="11" ry="9" fill={a} />
        <circle cx="25" cy="33" r="7" fill="#fff" /><circle cx="39" cy="33" r="7" fill="#fff" />
        <circle cx="25.5" cy="33.5" r="3.6" fill={D} /><circle cx="39.5" cy="33.5" r="3.6" fill={D} />
        <circle cx="26.6" cy="32.2" r="1" fill="#fff" /><circle cx="40.6" cy="32.2" r="1" fill="#fff" />
        <path d="M29.5 38h5L32 43z" fill="#F5A524" />
      </g>);
    case 'parrot':
      return (<g>
        <path d="M30 8q4 6 2 12M36 9q-1 6-3 11M24 11q5 4 6 10" stroke={c} strokeWidth="4" strokeLinecap="round" fill="none" />
        <ellipse cx="32" cy="36" rx="17" ry="17" fill={c} />
        <ellipse cx="32" cy="44" rx="11" ry="8" fill={a} />
        <Eyes y={32} gap={8} r={3} />
        <path d="M27 38q5-4 10 0 1 6-5 10 2-6-5-10z" fill="#F5A524" /><path d="M29 40q3-2 6 0" stroke="#C27A10" strokeWidth="1" fill="none" />
      </g>);
    case 'peacock':
      return (<g>
        <g>{Array.from({ length: 7 }, (_, i) => { const t = Math.PI * (1.08 + (i / 6) * 0.84); const x = 32 + Math.cos(t) * 22; const y = 40 + Math.sin(t) * 22; return (
          <g key={i}><ellipse cx={x} cy={y} rx="6" ry="7.5" fill={a} transform={`rotate(${(t * 180) / Math.PI + 90} ${x} ${y})`} /><circle cx={x} cy={y} r="2.8" fill={c} /><circle cx={x} cy={y} r="1.3" fill={D} /></g>
        ); })}</g>
        <ellipse cx="32" cy="44" rx="10" ry="14" fill={c} />
        <path d="M32 18v-6M29 19l-3-5M35 19l3-5" stroke={c} strokeWidth="1.6" strokeLinecap="round" /><circle cx="32" cy="11" r="2" fill={a} /><circle cx="25.5" cy="13.5" r="1.6" fill={a} /><circle cx="38.5" cy="13.5" r="1.6" fill={a} />
        <circle cx="32" cy="26" r="8" fill={c} />
        <Eyes y={25} gap={3.5} r={2.2} /><path d="M30.5 29h3L32 32z" fill="#F5A524" />
      </g>);
    case 'octopus':
      return (<g>
        <g stroke={c} strokeWidth="5" strokeLinecap="round" fill="none">
          <path d="M18 44q-4 8 0 12" /><path d="M26 47q-2 7 1 11" /><path d="M38 47q2 7-1 11" /><path d="M46 44q4 8 0 12" />
        </g>
        <path d="M13 38q0-24 19-24t19 24q0 9-19 9t-19-9z" fill={c} />
        <circle cx="22" cy="22" r="2.5" fill={a} opacity=".8" /><circle cx="41" cy="20" r="3.2" fill={a} opacity=".8" />
        <Eyes y={33} gap={7} /><Cheeks y={39} gap={12} />
        <path d="M29 40q3 3 6 0" stroke={D} strokeWidth="1.5" fill="none" strokeLinecap="round" />
      </g>);
    case 'dolphin':
      return (<g>
        <path d="M32 14q8 2 10 10l-10-2z" fill={c} />
        <path d="M14 42q-6 4-6 10 6-2 10-6zM50 42q6 4 6 10-6-2-10-6z" fill={c} />
        <ellipse cx="32" cy="36" rx="18" ry="16" fill={c} />
        <ellipse cx="32" cy="45" rx="10" ry="6" fill={a} />
        <Eyes y={32} gap={8} r={2.8} />
        <path d="M27 44q5 3 10 0" stroke={D} strokeWidth="1.5" fill="none" strokeLinecap="round" />
        <circle cx="32" cy="22" r="1.4" fill={D} opacity=".5" />
      </g>);
    case 'fish':
      return (<g>
        <path d="M44 36l14-11v22z" fill={c} />
        <path d="M30 22q8 0 10 6l-12-1z" fill={a} />
        <ellipse cx="28" cy="36" rx="19" ry="14" fill={c} />
        <path d="M30 26q6 10 0 20" stroke={a} strokeWidth="2" fill="none" opacity=".7" />
        <circle cx="18" cy="33" r="4" fill="#fff" /><circle cx="17.5" cy="33.5" r="2.3" fill={D} /><circle cx="16.8" cy="32.6" r=".8" fill="#fff" />
        <path d="M11 40q3 2 5 0" stroke={D} strokeWidth="1.4" fill="none" strokeLinecap="round" />
        <circle cx="8" cy="22" r="2" fill="none" stroke={a} strokeWidth="1" /><circle cx="12" cy="15" r="1.4" fill="none" stroke={a} strokeWidth="1" />
      </g>);
    case 'turtle':
      return (<g>
        <circle cx="32" cy="22" r="10" fill={a} />
        <Eyes y={21} gap={4.5} r={2.3} /><path d="M29 26q3 2 6 0" stroke={D} strokeWidth="1.2" fill="none" strokeLinecap="round" />
        <ellipse cx="14" cy="50" rx="5" ry="3.5" fill={a} /><ellipse cx="50" cy="50" rx="5" ry="3.5" fill={a} />
        <path d="M10 50q0-20 22-20t22 20z" fill={c} />
        <g fill="none" stroke={a} strokeWidth="1.6" opacity=".8"><path d="M26 36l6-3 6 3v6l-6 3-6-3z" /><path d="M20 49l6-7M44 49l-6-7M32 45v5" /></g>
      </g>);
    case 'penguin':
      return (<g>
        <ellipse cx="32" cy="38" rx="18" ry="19" fill="#2E3140" />
        <ellipse cx="32" cy="41" rx="12" ry="14" fill="#fff" />
        <Eyes y={33} gap={6} r={2.8} />
        <path d="M28.5 38h7L32 42z" fill="#F5A524" />
        <path d="M17 48q15 6 30 0v4q-15 6-30 0z" fill={c} /><path d="M40 51l3 8h4l-2-9z" fill={c} />
      </g>);
    case 'bee':
      return (<g>
        <ellipse cx="22" cy="20" rx="7" ry="9" fill="#fff" opacity=".85" transform="rotate(-25 22 20)" /><ellipse cx="42" cy="20" rx="7" ry="9" fill="#fff" opacity=".85" transform="rotate(25 42 20)" />
        <path d="M27 18q-3-7-6-9M37 18q3-7 6-9" stroke={D} strokeWidth="1.4" fill="none" strokeLinecap="round" /><circle cx="21" cy="9" r="1.8" fill={D} /><circle cx="43" cy="9" r="1.8" fill={D} />
        <ellipse cx="32" cy="37" rx="18" ry="17" fill={c} />
        <path d="M15 42q17 6 34 0M17 49q15 5 30 0" stroke={D} strokeWidth="4" fill="none" opacity=".8" />
        <Eyes y={32} gap={7} /><path d="M29 38q3 2 6 0" stroke={D} strokeWidth="1.4" fill="none" strokeLinecap="round" />
      </g>);
  }
}

const BUILD: Record<AnimalBuild, string> = {
  small: 'translate(32 60) scale(.9) translate(-32 -60)',
  tall: 'translate(32 62) scale(.94 1.12) translate(-32 -62)',
  strong: 'translate(32 60) scale(1.16 1.04) translate(-32 -60)',
  round: 'translate(32 60) scale(1.1) translate(-32 -60)',
};

export function AnimalAvatar({ animal, size = 32, className, ring }: { animal: PersonalAnimal; size?: number; className?: string; ring?: boolean }) {
  const id = useId().replace(/:/g, '');
  return (
    <span aria-hidden title={`${animal.label}. ${animal.why}`} className={`inline-grid shrink-0 select-none place-items-center overflow-hidden rounded-full ${ring ? 'ring-2 ring-accent' : ''} ${className ?? ''}`}
      style={{ width: size, height: size, background: `color-mix(in oklab, ${animal.accent} 70%, var(--surface, #fff))` }}>
      <svg viewBox="0 0 64 64" width={size} height={size}>
        <defs><clipPath id={`${id}-c`}><circle cx="32" cy="32" r="32" /></clipPath></defs>
        <g clipPath={`url(#${id}-c)`}><g transform={BUILD[animal.build]}>{draw(animal.species, animal.color, animal.accent)}</g></g>
      </svg>
    </span>
  );
}
