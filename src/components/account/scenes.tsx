/* Flat pastel illustrations for each onboarding step. Original drawings; fixed colours so they read the same in both themes. */

export type Tone = 'sky' | 'mint' | 'peach' | 'lilac' | 'lemon' | 'rose';

/** Scene background, button fill and button ink per tone. */
export const TONES: Record<Tone, { bg: string; btn: string; ink: string; deep: string }> = {
  sky: { bg: '#DDF1FF', btn: '#CDEBFF', ink: '#1D6FB8', deep: '#2F86E0' },
  mint: { bg: '#DDF7EC', btn: '#C8F1DF', ink: '#13795B', deep: '#12996C' },
  peach: { bg: '#FFE9D9', btn: '#FFDCC2', ink: '#B4561B', deep: '#EE6A1F' },
  lilac: { bg: '#F1E6FF', btn: '#E7D6FF', ink: '#7240C2', deep: '#8B5CF6' },
  lemon: { bg: '#FFF4C2', btn: '#FFEC9C', ink: '#8A6A00', deep: '#8B5CF6' },
  rose: { bg: '#FFE3EE', btn: '#FFD2E3', ink: '#B4235D', deep: '#E2457F' },
};

const S = ({ children }: { children: React.ReactNode }) => (
  <svg viewBox="0 0 320 180" className="h-full w-full" fill="none" aria-hidden>{children}</svg>
);
const Spark = ({ x, y, c = '#FFC83D', s = 1 }: { x: number; y: number; c?: string; s?: number }) => (
  <path transform={`translate(${x} ${y}) scale(${s})`} d="M0-9l2.4 6.6L9 0l-6.6 2.4L0 9l-2.4-6.6L-9 0l6.6-2.4z" fill={c} />
);
const Ground = ({ c }: { c: string }) => <ellipse cx="160" cy="166" rx="120" ry="10" fill={c} opacity=".35" />;

/** Hello: a round buddy waving next to a door. */
export function HelloScene() {
  return (
    <S>
      <Ground c="#3BA3F5" />
      <circle cx="70" cy="48" r="16" fill="#FFD166" />
      <rect x="182" y="42" width="66" height="122" rx="10" fill="#fff" />
      <rect x="190" y="50" width="50" height="114" rx="6" fill="#7CC4FF" />
      <circle cx="230" cy="110" r="4" fill="#fff" />
      <circle cx="128" cy="112" r="40" fill="#FF8FB8" />
      <circle cx="116" cy="104" r="4.5" fill="#2B2B3A" /><circle cx="140" cy="104" r="4.5" fill="#2B2B3A" />
      <path d="M116 122c7 7 17 7 24 0" stroke="#2B2B3A" strokeWidth="4" strokeLinecap="round" />
      <path d="M166 96c10-6 14-18 10-28" stroke="#FF8FB8" strokeWidth="12" strokeLinecap="round" />
      <path d="M90 128c-10 6-14 16-12 26" stroke="#FF8FB8" strokeWidth="12" strokeLinecap="round" />
      <Spark x={262} y={36} /><Spark x={42} y={110} c="#3BA3F5" s={0.7} />
    </S>
  );
}

/** Connect: a phone with two app tiles linked by dotted lines. */
export function ConnectScene() {
  return (
    <S>
      <Ground c="#3BA3F5" />
      <path d="M92 76C120 40 200 40 228 76" stroke="#3BA3F5" strokeWidth="3" strokeDasharray="2 8" strokeLinecap="round" />
      <rect x="128" y="34" width="64" height="124" rx="14" fill="#2B2B3A" />
      <rect x="134" y="44" width="52" height="100" rx="8" fill="#fff" />
      <circle cx="160" cy="78" r="14" fill="#FFD166" />
      <rect x="146" y="100" width="28" height="6" rx="3" fill="#DDF1FF" /><rect x="142" y="112" width="36" height="6" rx="3" fill="#DDF1FF" />
      <rect x="54" y="74" width="54" height="54" rx="14" fill="#0A66C2" transform="rotate(-8 81 101)" />
      <text x="67" y="114" fill="#fff" fontSize="30" fontWeight="700" fontFamily="system-ui, sans-serif" transform="rotate(-8 81 101)">in</text>
      <rect x="212" y="74" width="54" height="54" rx="14" fill="url(#ig)" transform="rotate(8 239 101)" />
      <rect x="226" y="88" width="26" height="26" rx="8" stroke="#fff" strokeWidth="3.5" transform="rotate(8 239 101)" />
      <circle cx="239" cy="101" r="6" stroke="#fff" strokeWidth="3.5" />
      <defs><linearGradient id="ig" x1="212" y1="128" x2="266" y2="74"><stop stopColor="#FFB34D" /><stop offset=".5" stopColor="#FF3D7F" /><stop offset="1" stopColor="#8B5CF6" /></linearGradient></defs>
      <Spark x={112} y={40} /><Spark x={286} y={58} c="#FF6FA5" s={0.7} />
    </S>
  );
}

/** Found: a profile card with a check badge. */
export function ProfileScene() {
  return (
    <S>
      <Ground c="#2FBF8F" />
      <rect x="76" y="34" width="168" height="120" rx="16" fill="#fff" transform="rotate(-4 160 94)" />
      <g transform="rotate(-4 160 94)">
        <rect x="76" y="34" width="168" height="36" rx="16" fill="#8EE3C0" />
        <circle cx="112" cy="76" r="20" fill="#FFD166" stroke="#fff" strokeWidth="5" />
        <rect x="96" y="108" width="90" height="9" rx="4.5" fill="#2B2B3A" />
        <rect x="96" y="124" width="122" height="7" rx="3.5" fill="#DDF7EC" />
        <rect x="96" y="136" width="70" height="7" rx="3.5" fill="#DDF7EC" />
      </g>
      <circle cx="244" cy="44" r="20" fill="#2FBF8F" />
      <path d="M235 44l6 6 12-12" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <Spark x={60} y={56} /><Spark x={276} y={120} c="#3BA3F5" s={0.7} />
    </S>
  );
}

/** Goals: a target with an arrow and a few coins. */
export function GoalsScene() {
  return (
    <S>
      <Ground c="#FF9B55" />
      <circle cx="160" cy="96" r="58" fill="#fff" />
      <circle cx="160" cy="96" r="44" fill="#FF9B55" />
      <circle cx="160" cy="96" r="30" fill="#fff" />
      <circle cx="160" cy="96" r="15" fill="#FF6FA5" />
      <path d="M160 96L232 40" stroke="#2B2B3A" strokeWidth="5" strokeLinecap="round" />
      <path d="M226 32l14 2-2 14" fill="#FFD166" />
      <path d="M232 40l12-10M232 40l14 4" stroke="#FFD166" strokeWidth="6" strokeLinecap="round" />
      <circle cx="74" cy="138" r="14" fill="#FFD166" /><circle cx="74" cy="138" r="8" stroke="#F5A700" strokeWidth="3" />
      <circle cx="98" cy="150" r="11" fill="#FFD166" /><circle cx="252" cy="146" r="12" fill="#FFD166" />
      <Spark x={70} y={52} c="#FF6FA5" /><Spark x={270} y={96} s={0.7} />
    </S>
  );
}

/** Personality: four little blobs with different faces. */
export function PersonalityScene() {
  const face = (x: number, y: number, mouth: string) => (
    <g>
      <circle cx={x - 7} cy={y - 4} r="3" fill="#2B2B3A" /><circle cx={x + 7} cy={y - 4} r="3" fill="#2B2B3A" />
      <path d={mouth} stroke="#2B2B3A" strokeWidth="3" strokeLinecap="round" fill="none" />
    </g>
  );
  return (
    <S>
      <Ground c="#A774F2" />
      <path d="M58 158c-6-38 12-62 38-62s40 26 34 62z" fill="#FF8FB8" />{face(96, 124, 'M88 134c5 5 11 5 16 0')}
      <rect x="132" y="62" width="58" height="96" rx="29" fill="#7CC4FF" />{face(161, 100, 'M153 112h16')}
      <path d="M200 158l30-86 30 86z" fill="#FFD166" />{face(230, 128, 'M222 138c5 4 11 4 16 0')}
      <circle cx="80" cy="56" r="14" fill="#8EE3C0" /><circle cx="76" cy="54" r="2.5" fill="#2B2B3A" /><circle cx="86" cy="54" r="2.5" fill="#2B2B3A" />
      <Spark x={276} y={52} c="#A774F2" /><Spark x={124} y={40} s={0.7} />
    </S>
  );
}

/** Business: a shop front with an awning and a rising chart. */
export function ShopScene() {
  return (
    <S>
      <Ground c="#FF9B55" />
      <rect x="88" y="78" width="144" height="82" rx="8" fill="#fff" />
      <path d="M80 56h160l-10 30H90z" fill="#FF9B55" />
      {[0, 1, 2, 3, 4].map((i) => <path key={i} d={`M${96 + i * 32} 56l-4 30`} stroke="#FFDCC2" strokeWidth="9" />)}
      <rect x="104" y="100" width="40" height="60" rx="5" fill="#FFE9D9" /><circle cx="136" cy="132" r="3" fill="#FF9B55" />
      <rect x="160" y="100" width="56" height="32" rx="5" fill="#DDF1FF" />
      <rect x="222" y="22" width="74" height="52" rx="12" fill="#fff" />
      <path d="M234 60l14-12 12 8 22-20" stroke="#2FBF8F" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <Spark x={56} y={44} /><Spark x={60} y={130} c="#FF6FA5" s={0.6} />
    </S>
  );
}

/** Learn: a browser window and chat bubbles passing a note. */
export function LearnScene() {
  return (
    <S>
      <Ground c="#A774F2" />
      <rect x="44" y="40" width="132" height="104" rx="12" fill="#fff" />
      <rect x="44" y="40" width="132" height="20" rx="10" fill="#E7D6FF" />
      <circle cx="58" cy="50" r="3.5" fill="#FF6FA5" /><circle cx="70" cy="50" r="3.5" fill="#FFD166" /><circle cx="82" cy="50" r="3.5" fill="#2FBF8F" />
      <rect x="58" y="72" width="70" height="8" rx="4" fill="#2B2B3A" /><rect x="58" y="88" width="100" height="6" rx="3" fill="#F1E6FF" />
      <rect x="58" y="100" width="86" height="6" rx="3" fill="#F1E6FF" /><rect x="58" y="112" width="94" height="6" rx="3" fill="#F1E6FF" />
      <path d="M196 54h80a12 12 0 0 1 12 12v30a12 12 0 0 1-12 12h-46l-16 14v-14h-18a12 12 0 0 1-12-12V66a12 12 0 0 1 12-12z" fill="#A774F2" />
      <rect x="204" y="70" width="62" height="7" rx="3.5" fill="#fff" opacity=".9" /><rect x="204" y="84" width="46" height="7" rx="3.5" fill="#fff" opacity=".7" />
      <path d="M150 150c24 8 52 4 70-16" stroke="#A774F2" strokeWidth="3" strokeDasharray="2 8" strokeLinecap="round" />
      <Spark x={290} y={40} /><Spark x={30} y={150} c="#3BA3F5" s={0.6} />
    </S>
  );
}

/** Wants: a megaphone with stars and a little crowd. */
export function MegaphoneScene() {
  return (
    <S>
      <Ground c="#FF6FA5" />
      <path d="M90 90l96-44v104L90 106z" fill="#FF6FA5" />
      <rect x="70" y="84" width="26" height="30" rx="6" fill="#2B2B3A" />
      <rect x="182" y="40" width="16" height="116" rx="8" fill="#fff" />
      <path d="M100 108l10 34h18l-8-30" fill="#2B2B3A" />
      <path d="M214 74c12 4 12 22 0 26M226 64c22 8 22 38 0 46" stroke="#FF6FA5" strokeWidth="5" strokeLinecap="round" />
      <circle cx="258" cy="146" r="10" fill="#7CC4FF" /><circle cx="280" cy="150" r="9" fill="#FFD166" /><circle cx="238" cy="152" r="8" fill="#8EE3C0" />
      <Spark x={260} y={40} /><Spark x={56} y={50} c="#A774F2" s={0.8} />
    </S>
  );
}

/** Creator: someone filming on a phone, hearts and a play button floating up. */
export function CreatorScene() {
  return (
    <S>
      <Ground c="#E2457F" />
      <circle cx="236" cy="44" r="18" fill="#FFD166" />
      {/* person */}
      <path d="M118 164c0-30 14-48 38-48s38 18 38 48z" fill="#8B5CF6" />
      <circle cx="156" cy="92" r="20" fill="#F4B998" />
      <path d="M136 90c0-16 10-26 22-26s22 10 20 28c-6-8-18-12-30-8z" fill="#2B2B3A" />
      <path d="M184 128l18-26" stroke="#F4B998" strokeWidth="10" strokeLinecap="round" />
      {/* phone */}
      <rect x="192" y="74" width="26" height="44" rx="6" fill="#2B2B3A" transform="rotate(14 205 96)" />
      <rect x="196" y="80" width="18" height="30" rx="3" fill="#FFD2E3" transform="rotate(14 205 96)" />
      {/* floating hearts + play */}
      <path d="M92 62c-3-6-13-5-13 2 0 6 8 10 13 14 5-4 13-8 13-14 0-7-10-8-13-2z" fill="#FF6FA5" />
      <path d="M70 104c-2-4-9-3-9 1.5 0 4 5.5 7 9 9.5 3.5-2.5 9-5.5 9-9.5 0-4.5-7-5.5-9-1.5z" fill="#FF6FA5" opacity=".7" />
      <circle cx="252" cy="120" r="16" fill="#fff" />
      <path d="M247 112v16l13-8z" fill="#E2457F" />
      <Spark x={118} y={40} /><Spark x={282} y={74} c="#8B5CF6" s={0.7} />
    </S>
  );
}

/** Exploring: a folded map with a pin and a dotted route. */
export function ExploreScene() {
  return (
    <S>
      <Ground c="#2F86E0" />
      <path d="M62 52l64-14 68 18 64-14v108l-64 14-68-18-64 14z" fill="#fff" />
      <path d="M126 38v108M194 56v108" stroke="#DDF1FF" strokeWidth="3" />
      <path d="M78 70c14 10 30 2 40 12s4 26 18 30" stroke="#8EE3C0" strokeWidth="10" strokeLinecap="round" opacity=".8" />
      <path d="M150 80c10-8 24-6 30 4s20 10 30 4" stroke="#7CC4FF" strokeWidth="10" strokeLinecap="round" opacity=".8" />
      <path d="M86 132c30-6 50-40 86-36s40 22 70 8" stroke="#2B2B3A" strokeWidth="3" strokeDasharray="3 8" strokeLinecap="round" />
      <path d="M232 46c-12 0-20 9-20 20 0 15 20 34 20 34s20-19 20-34c0-11-8-20-20-20z" fill="#E2457F" />
      <circle cx="232" cy="66" r="7" fill="#fff" />
      <Spark x={46} y={40} /><Spark x={286} y={130} c="#2F86E0" s={0.7} />
    </S>
  );
}
