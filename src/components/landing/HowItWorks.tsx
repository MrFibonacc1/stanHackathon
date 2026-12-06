import { FileArchive, Link2 } from "lucide-react";
import type { ReactNode } from "react";
import { FACES, type Face } from "./people";
import { Avatar, Container, Heading, Tag } from "./parts";
import { Reveal } from "./Reveal";

const STEPS: { n: string; title: string; body: string; bg: string; art: ReactNode }[] = [
  {
    n: "1",
    title: "Drop in your exports",
    body: "Your LinkedIn and Instagram downloads. It takes about a minute.",
    bg: "var(--peach-soft)",
    art: <Exports />,
  },
  {
    n: "2",
    title: "See your web",
    body: "Friends, friends of friends, and the warmest path to anyone.",
    bg: "var(--sky-soft)",
    art: <Web />,
  },
  {
    n: "3",
    title: "Team up and film",
    body: "Join a brand campaign with a creator one friend away.",
    bg: "var(--pink-soft)",
    art: <Pair />,
  },
];

export function HowItWorks() {
  return (
    <Container id="how" label="how-title" className="pt-28 md:pt-36">
      <div className="flex flex-col items-start gap-5">
        <Tag className="bg-[var(--mint)]">How it works</Tag>
        <Heading id="how-title">Three steps from &ldquo;who do I know?&rdquo; to your next collab.</Heading>
      </div>
      <ol className="mt-12 grid gap-5 md:grid-cols-3">
        {STEPS.map((s, i) => (
          <li key={s.n}>
            <Reveal delay={i * 110} className="h-full">
              <div className="sc-soft flex h-full flex-col overflow-hidden p-6 shadow-[4px_5px_0_var(--ink)] md:p-7" style={{ background: s.bg }}>
                <span className="lp-head grid size-11 place-items-center rounded-full border-2 border-[var(--ink)] bg-white text-[20px] font-extrabold">{s.n}</span>
                <h3 className="mt-5 text-[26px] font-extrabold leading-[30px] tracking-[-0.03em]">{s.title}</h3>
                <p className="mt-2 text-[16px] leading-[24px] text-[var(--lp-body)]">{s.body}</p>
                <div className="mt-6 flex flex-1 items-end" aria-hidden>{s.art}</div>
              </div>
            </Reveal>
          </li>
        ))}
      </ol>
    </Container>
  );
}

function Exports() {
  return (
    <div className="w-full space-y-2.5">
      {[
        { name: "linkedin-export.zip", c: "var(--sky)" },
        { name: "instagram-export.zip", c: "var(--pink)" },
      ].map((f, i) => (
        <div key={f.name} className="sc-sticker flex items-center gap-3 px-3 py-2.5" style={{ rotate: `${i ? 1.5 : -1.5}deg` }}>
          <span className="grid size-9 place-items-center rounded-xl border-2 border-[var(--ink)]" style={{ background: f.c }}>
            <FileArchive size={17} strokeWidth={2.25} />
          </span>
          <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{f.name}</span>
          <span className="text-[12px] font-bold text-[var(--lp-muted)]">done</span>
        </div>
      ))}
      <div className="sc-sticker px-3 py-2.5">
        <div className="flex justify-between text-[13px] font-bold">
          <span>Mapping your people</span>
          <span>1,284</span>
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full border-2 border-[var(--ink)] bg-white">
          <div className="h-full w-[82%] rounded-full bg-[var(--mint)]" />
        </div>
      </div>
    </div>
  );
}

const RING: { f: Face; x: number; y: number }[] = [
  { f: FACES.mateo, x: 60, y: 46 },
  { f: FACES.lena, x: 250, y: 38 },
  { f: FACES.sam, x: 268, y: 150 },
  { f: FACES.jordan, x: 40, y: 160 },
];

function Web() {
  const you = { x: 150, y: 100 };
  const far = { x: 18, y: 104 };
  return (
    <div className="relative mx-auto aspect-[300/210] w-full max-w-[320px]">
      <svg viewBox="0 0 300 210" className="absolute inset-0 size-full" fill="none">
        {RING.map((r) => (
          <line key={r.f.photo} x1={you.x} y1={you.y} x2={r.x} y2={r.y} stroke="var(--ink)" strokeWidth="2" opacity="0.25" />
        ))}
        <path d={`M${you.x} ${you.y} L60 46 L${far.x + 4} ${far.y}`} stroke="var(--hot)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className="sc-dash" />
        {[
          [250, 38, 292, 10],
          [268, 150, 296, 196],
          [40, 160, 10, 200],
        ].map(([a, b, c, d]) => (
          <line key={`${a}${b}`} x1={a} y1={b} x2={c} y2={d} stroke="var(--ink)" strokeWidth="2" opacity="0.18" />
        ))}
      </svg>
      {RING.map((r) => (
        <Pin key={r.f.photo} x={r.x} y={r.y}><Avatar face={r.f} size={40} decorative /></Pin>
      ))}
      <Pin x={far.x} y={far.y}><Avatar face={FACES.omar} size={34} decorative className="border-[var(--hot)]" /></Pin>
      <Pin x={you.x} y={you.y}>
        <span className="lp-head grid size-14 place-items-center rounded-full border-2 border-[var(--ink)] bg-[var(--sun)] text-[15px] font-extrabold shadow-[3px_3px_0_var(--ink)]">You</span>
      </Pin>
    </div>
  );
}

function Pin({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return (
    <span className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${(x / 300) * 100}%`, top: `${(y / 210) * 100}%` }}>
      {children}
    </span>
  );
}

function Pair() {
  return (
    <div className="sc-sticker w-full p-4">
      <div className="flex items-center justify-center">
        <Avatar face={FACES.zoe} size={72} decorative />
        <span className="z-10 -mx-3 grid size-9 place-items-center rounded-full border-2 border-[var(--ink)] bg-[var(--sun)]">
          <Link2 size={16} strokeWidth={2.5} />
        </span>
        <Avatar face={FACES.kofi} size={72} decorative />
      </div>
      <p className="lp-head mt-3 text-center text-[19px] font-extrabold tracking-[-0.02em]">Zoe + Kofi</p>
      <p className="text-center text-[13px] font-semibold text-[var(--lp-body)]">via Ana · Glow week campaign</p>
    </div>
  );
}
