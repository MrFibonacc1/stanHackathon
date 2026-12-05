/* Graffiti-style card art: a sprayed wall, bubble-letter tags with thick outlines, drips and splatter.
   Original drawings. Each fills a square and is cropped to the card's top half. */

import { useId, type ReactNode } from 'react';

const INK = '#16131f';

function Wall({ id, from, to, children }: { id: string; from: string; to: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 260 280" preserveAspectRatio="xMidYMid slice" className="h-full w-full" fill="none" aria-hidden>
      <defs>
        <linearGradient id={`${id}-wall`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={from} /><stop offset="1" stopColor={to} />
        </linearGradient>
        <filter id={`${id}-spray`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="9" /></filter>
        <pattern id={`${id}-bricks`} width="40" height="20" patternUnits="userSpaceOnUse">
          <path d="M0 20h40M20 0v10M0 10h40M40 10v10" stroke="#fff" strokeOpacity=".09" strokeWidth="1.5" />
        </pattern>
      </defs>
      <rect width="260" height="280" fill={`url(#${id}-wall)`} />
      <rect width="260" height="280" fill={`url(#${id}-bricks)`} />
      {children}
    </svg>
  );
}

/** A soft sprayed cloud of colour. */
const Spray = ({ id, x, y, r, c, o = 0.75 }: { id: string; x: number; y: number; r: number; c: string; o?: number }) => (
  <circle cx={x} cy={y} r={r} fill={c} opacity={o} filter={`url(#${id}-spray)`} />
);
/** Paint running down from (x, y). */
const Drip = ({ x, y, h, c, w = 6 }: { x: number; y: number; h: number; c: string; w?: number }) => (
  <g>
    <rect x={x - w / 2} y={y} width={w} height={h} rx={w / 2} fill={c} />
    <circle cx={x} cy={y + h} r={w * 0.75} fill={c} />
  </g>
);
/** Splatter dots. */
const Splat = ({ pts, c }: { pts: [number, number, number][]; c: string }) => (
  <g fill={c}>{pts.map(([x, y, r]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} />)}</g>
);
/** Bubble-letter tag: thick dark outline, bright fill, white shine. */
function Tag({ text, x, y, size, fill, rotate = -8, shine = '#fff' }: { text: string; x: number; y: number; size: number; fill: string; rotate?: number; shine?: string }) {
  const common = { x, y, fontSize: size, fontWeight: 900, fontFamily: '"Arial Black", "Helvetica Neue", system-ui, sans-serif', textAnchor: 'middle' as const, transform: `rotate(${rotate} ${x} ${y})`, letterSpacing: -1 };
  return (
    <g>
      <text {...common} dx="4" dy="5" fill={INK}>{text}</text>
      <text {...common} fill={fill} stroke={INK} strokeWidth={size * 0.11} strokeLinejoin="round" paintOrder="stroke">{text}</text>
      <text {...common} fill="none" stroke={shine} strokeWidth="1.6" strokeOpacity=".55" dy={-size * 0.06} dx={-1}>{text}</text>
    </g>
  );
}
/** Comic burst star. */
const Burst = ({ x, y, r, c }: { x: number; y: number; r: number; c: string }) => {
  const pts = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    const rr = i % 2 ? r * 0.62 : r;
    return `${(x + Math.cos(a) * rr).toFixed(1)},${(y + Math.sin(a) * rr).toFixed(1)}`;
  }).join(' ');
  return <polygon points={pts} fill={c} stroke={INK} strokeWidth="4" strokeLinejoin="round" />;
};
/** Little sparkle with an outline. */
const Twinkle = ({ x, y, s = 1, c = '#fff' }: { x: number; y: number; s?: number; c?: string }) => (
  <path transform={`translate(${x} ${y}) scale(${s})`} d="M0-12l3 9 9 3-9 3-3 9-3-9-9-3 9-3z" fill={c} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
);

/** Creators: a phone camera mid-shot, hearts flying, "CREATE" in hot pink bubble letters. */
export function GraffitiCreator() {
  const id = useId().replace(/:/g, '');
  return (
    <Wall id={id} from="#7B2FF7" to="#FF3D8B">
      <Spray id={id} x={60} y={70} r={60} c="#FFD23F" o={0.55} />
      <Spray id={id} x={210} y={210} r={70} c="#00E0C6" o={0.45} />
      <Drip x={42} y={0} h={46} c="#FFD23F" /><Drip x={58} y={0} h={28} c="#FFD23F" w={5} /><Drip x={220} y={0} h={56} c="#00E0C6" w={7} />
      <Burst x={186} y={86} r={42} c="#FFD23F" />
      {/* phone */}
      <g transform="rotate(-12 110 130)">
        <rect x="72" y="66" width="76" height="124" rx="16" fill="#fff" stroke={INK} strokeWidth="5" />
        <rect x="82" y="80" width="56" height="88" rx="8" fill="#FF3D8B" stroke={INK} strokeWidth="3" />
        <circle cx="110" cy="124" r="18" fill="#fff" stroke={INK} strokeWidth="4" />
        <path d="M105 114v20l16-10z" fill={INK} />
        <circle cx="96" cy="72" r="3" fill={INK} />
      </g>
      <text x="186" y="94" fontSize="18" fontWeight="900" textAnchor="middle" fill={INK} fontFamily='"Arial Black", system-ui, sans-serif' transform="rotate(10 186 94)">REC</text>
      {/* hearts */}
      <path d="M198 152c-4-9-18-7-18 3 0 9 11 15 18 20 7-5 18-11 18-20 0-10-14-12-18-3z" fill="#FF3D8B" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <path d="M38 132c-3-6-12-5-12 2 0 6 7 10 12 13 5-3 12-7 12-13 0-7-9-8-12-2z" fill="#FFD23F" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
      <Twinkle x={40} y={188} /><Twinkle x={226} y={30} s={0.8} c="#FFD23F" />
      <Splat c="#fff" pts={[[24, 220, 3], [34, 230, 2], [232, 120, 3], [244, 132, 2], [150, 40, 2.5]]} />
      <Tag text="CREATE" x={130} y={246} size={46} fill="#FFD23F" rotate={-7} />
    </Wall>
  );
}

/** Explorers: big cartoon eyes peeking over the wall, a compass star, "LOOK" in mint letters. */
export function GraffitiExplore() {
  const id = useId().replace(/:/g, '');
  return (
    <Wall id={id} from="#0BB5A8" to="#2563EB">
      <Spray id={id} x={200} y={60} r={60} c="#B6FF3B" o={0.5} />
      <Spray id={id} x={50} y={220} r={70} c="#FF7AE0" o={0.45} />
      <Drip x={196} y={0} h={40} c="#B6FF3B" /><Drip x={212} y={0} h={62} c="#B6FF3B" w={7} /><Drip x={30} y={0} h={30} c="#FF7AE0" w={5} />
      {/* eyes */}
      <g>
        <ellipse cx="96" cy="118" rx="34" ry="40" fill="#fff" stroke={INK} strokeWidth="5" />
        <ellipse cx="166" cy="118" rx="34" ry="40" fill="#fff" stroke={INK} strokeWidth="5" />
        <circle cx="106" cy="126" r="15" fill={INK} /><circle cx="176" cy="126" r="15" fill={INK} />
        <circle cx="111" cy="120" r="5" fill="#fff" /><circle cx="181" cy="120" r="5" fill="#fff" />
        <path d="M60 76c14-12 50-14 66-2M132 74c16-12 52-10 66 2" stroke={INK} strokeWidth="6" strokeLinecap="round" />
        <path d="M58 170h150" stroke={INK} strokeWidth="6" strokeLinecap="round" />
      </g>
      {/* compass star */}
      <g transform="translate(214 196)">
        <path d="M0-26L7-7 26 0 7 7 0 26-7 7-26 0-7-7z" fill="#B6FF3B" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
        <circle r="5" fill={INK} />
      </g>
      {/* arrow swoosh */}
      <path d="M26 64c22-34 70-40 92-20" stroke="#FF7AE0" strokeWidth="9" strokeLinecap="round" />
      <path d="M108 30l14 16-20 6" fill="#FF7AE0" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
      <Twinkle x={232} y={104} s={0.8} c="#FF7AE0" /><Twinkle x={36} y={150} s={0.9} c="#B6FF3B" />
      <Splat c="#fff" pts={[[150, 30, 3], [160, 40, 2], [20, 110, 3], [240, 160, 2.5], [130, 196, 2]]} />
      <Tag text="LOOK" x={124} y={248} size={52} fill="#B6FF3B" rotate={-6} />
    </Wall>
  );
}

/** Businesses: a megaphone blasting, a gold coin, a rising arrow, "SHOP" in orange letters. */
export function GraffitiBusiness() {
  const id = useId().replace(/:/g, '');
  return (
    <Wall id={id} from="#FF6B1A" to="#E11D48">
      <Spray id={id} x={60} y={60} r={64} c="#FFE53B" o={0.55} />
      <Spray id={id} x={210} y={200} r={70} c="#7B2FF7" o={0.45} />
      <Drip x={70} y={0} h={52} c="#FFE53B" w={7} /><Drip x={86} y={0} h={30} c="#FFE53B" w={5} /><Drip x={228} y={0} h={38} c="#7B2FF7" />
      {/* rising arrow */}
      <path d="M30 190l50-46 34 26 64-64" stroke="#fff" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M30 190l50-46 34 26 64-64" stroke={INK} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" opacity=".9" transform="translate(3 4)" />
      <path d="M160 96l26-4-4 26z" fill="#fff" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      {/* megaphone */}
      <g transform="rotate(-14 150 150)">
        <path d="M120 132l62-30v80l-62-26z" fill="#FFE53B" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
        <rect x="100" y="130" width="24" height="30" rx="6" fill="#fff" stroke={INK} strokeWidth="5" />
        <path d="M112 160l8 26h14l-6-24" fill="#fff" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
        <path d="M196 118c10 6 10 26 0 32M210 106c18 10 18 46 0 56" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
      </g>
      {/* coin */}
      <circle cx="58" cy="88" r="24" fill="#FFE53B" stroke={INK} strokeWidth="5" />
      <text x="58" y="98" fontSize="28" fontWeight="900" textAnchor="middle" fill={INK} fontFamily='"Arial Black", system-ui, sans-serif'>$</text>
      <Twinkle x={226} y={52} c="#FFE53B" /><Twinkle x={30} y={140} s={0.7} />
      <Splat c="#fff" pts={[[200, 30, 3], [212, 42, 2], [20, 230, 3], [244, 150, 2.5], [120, 70, 2]]} />
      <Tag text="SHOP" x={130} y={248} size={52} fill="#FFE53B" rotate={-7} />
    </Wall>
  );
}
