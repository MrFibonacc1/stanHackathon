/**
 * A small, static SVG web for the landing mocks: you in the middle, your friends around you,
 * their friends further out, and one warm path drawn in the accent colour.
 * No canvas or WebGL, so it is cheap on phones.
 */

type Node = { x: number; y: number; hop: 1 | 2 | 3 };

const CX = 300;
const CY = 220;
const LAYERS = ["--l-linkedin", "--l-ig-followers", "--l-school", "--l-company", "--l-ig-following", "--l-field"];

const r1 = (v: number) => Math.round(v * 10) / 10;

function rand(seed: number) {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

const ring1: Node[] = Array.from({ length: 8 }, (_, i) => {
  const a = (i / 8) * Math.PI * 2 - Math.PI / 2 + 0.3;
  const r = 92 + rand(i + 1) * 18;
  return { x: r1(CX + Math.cos(a) * r * 1.25), y: r1(CY + Math.sin(a) * r), hop: 1 };
});
const ring2: Node[] = Array.from({ length: 18 }, (_, i) => {
  const a = (i / 18) * Math.PI * 2 - Math.PI / 2 + 0.12 + rand(i + 40) * 0.15;
  const r = 160 + rand(i + 20) * 34;
  return { x: r1(CX + Math.cos(a) * r * 1.35), y: r1(CY + Math.sin(a) * r), hop: 2 };
});
const ring3: Node[] = Array.from({ length: 22 }, (_, i) => {
  const a = (i / 22) * Math.PI * 2 + rand(i + 70) * 0.2;
  const r = 215 + rand(i + 90) * 30;
  return { x: r1(CX + Math.cos(a) * r * 1.4), y: r1(CY + Math.sin(a) * r), hop: 3 };
});

const edges: { a: Node; b: Node; layer: string }[] = [];
ring1.forEach((n, i) => edges.push({ a: { x: CX, y: CY, hop: 1 }, b: n, layer: LAYERS[i % LAYERS.length] }));
ring2.forEach((n, i) => {
  edges.push({ a: ring1[Math.floor((i / 18) * 8) % 8], b: n, layer: LAYERS[(i + 2) % LAYERS.length] });
  if (i % 3 === 0) edges.push({ a: ring1[(Math.floor((i / 18) * 8) + 1) % 8], b: n, layer: LAYERS[(i + 4) % LAYERS.length] });
});
ring3.forEach((n, i) => edges.push({ a: ring2[Math.floor((i / 22) * 18) % 18], b: n, layer: LAYERS[(i + 1) % LAYERS.length] }));

// The highlighted route: You -> Priya (ring1[1]) -> Valentina (ring2[4]).
const PRIYA = ring1[1];
const VALENTINA = ring2[4];

const fill = { 1: "var(--hop-1)", 2: "var(--hop-2)", 3: "var(--hop-3)" } as const;
const size = { 1: 4.5, 2: 3.2, 3: 2.4 } as const;

function Tag({ x, y, label, accent = false }: { x: number; y: number; label: string; accent?: boolean }) {
  const w = label.length * 6.4 + 16;
  return (
    <g transform={`translate(${r1(x - w / 2)} ${r1(y)})`}>
      <rect width={w} height={20} rx={10} style={{ fill: accent ? "var(--accent)" : "var(--lp-window)", stroke: accent ? "none" : "var(--lp-hair)" }} />
      <text
        x={w / 2}
        y={13.5}
        textAnchor="middle"
        style={{ fill: accent ? "#fff" : "var(--lp-text)", fontSize: 11, fontWeight: 600, fontFamily: "inherit" }}
      >
        {label}
      </text>
    </g>
  );
}

export function MiniWeb({ className, animate = true }: { className?: string; animate?: boolean }) {
  const d = `M${CX} ${CY} L${PRIYA.x} ${PRIYA.y} L${VALENTINA.x} ${VALENTINA.y}`;
  return (
    <svg viewBox="0 0 600 440" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden>
      <g strokeWidth={0.9} opacity={0.38}>
        {edges.map((e, i) => (
          <line key={i} x1={e.a.x} y1={e.a.y} x2={e.b.x} y2={e.b.y} style={{ stroke: `var(${e.layer})` }} />
        ))}
      </g>
      {[...ring3, ...ring2, ...ring1].map((n, i) => (
        <circle key={i} cx={n.x} cy={n.y} r={size[n.hop]} style={{ fill: fill[n.hop] }} />
      ))}
      <path
        d={d}
        fill="none"
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={animate ? "lp-draw" : undefined}
        style={{ stroke: "var(--accent)", ["--len" as string]: 420 }}
      />
      {animate && <path d={d} fill="none" strokeWidth={3} strokeLinecap="round" className="lp-flow" style={{ stroke: "#fff", opacity: 0.8 }} />}
      <circle cx={VALENTINA.x} cy={VALENTINA.y} r={6} style={{ fill: "var(--accent)" }} />
      {animate && <circle cx={VALENTINA.x} cy={VALENTINA.y} r={6} className="lp-pulse" style={{ fill: "var(--accent)" }} />}
      <circle cx={PRIYA.x} cy={PRIYA.y} r={6} style={{ fill: "var(--hop-1)", stroke: "var(--accent)", strokeWidth: 2 }} />
      <circle cx={CX} cy={CY} r={16} style={{ fill: "var(--accent-soft)" }} />
      <circle cx={CX} cy={CY} r={8} style={{ fill: "var(--accent)" }} />
      <Tag x={CX} y={CY + 16} label="You" accent />
      <Tag x={PRIYA.x + 4} y={PRIYA.y + 10} label="Priya" />
      <Tag x={VALENTINA.x} y={VALENTINA.y - 30} label="Valentina" />
    </svg>
  );
}
