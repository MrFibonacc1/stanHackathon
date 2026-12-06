import Link from "next/link";
import {
  Box,
  Building2,
  Compass,
  Handshake,
  Megaphone,
  Network,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
  type LucideIcon,
} from "lucide-react";
import { MotionOnly } from "./MotionOnly";
import { Container, Eyebrow, Heading } from "./parts";

function JustAsk() {
  return (
    <div className="relative h-full overflow-hidden" aria-hidden>
      <svg viewBox="0 0 520 300" className="absolute inset-0 h-full w-full" preserveAspectRatio="xMinYMax meet">
        <defs>
          <path id="lp-curve" d="M150 252 C 240 252, 220 150, 300 150 S 380 215, 440 140 S 500 70, 560 78" />
        </defs>
        <use href="#lp-curve" fill="none" style={{ stroke: "var(--lp-hair)" }} strokeDasharray="3 6" />
        <text style={{ fill: "var(--lp-text)", fontSize: 17, fontWeight: 500, letterSpacing: "-0.01em" }}>
          <textPath href="#lp-curve" startOffset="0%">
            a climbing-gym regular in Toronto who does brand deals
            <MotionOnly>
              <animate attributeName="startOffset" values="-100%;0%;0%" keyTimes="0;0.6;1" dur="7s" repeatCount="indefinite" />
            </MotionOnly>
          </textPath>
        </text>
        <g transform="translate(24 232)">
          <rect width="112" height="40" rx="20" style={{ fill: "var(--lp-pill)" }} />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <rect
              key={i}
              x={18 + i * 6}
              y={13}
              width={2}
              height={14}
              rx={1}
              className="lp-bar"
              style={{ fill: "var(--lp-pill-ink)", animationDelay: `${i * 0.12}s` }}
            />
          ))}
          <text x={64} y={25} style={{ fill: "var(--lp-pill-ink)", fontSize: 12, opacity: 0.7, fontFamily: "var(--font-mono)" }}>
            0:04
          </text>
        </g>
      </svg>
      <div className="absolute right-6 top-6 max-w-[230px] rounded-2xl rounded-tr-md border border-[var(--lp-hair)] bg-[var(--lp-window)] p-3 shadow-sm">
        <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-muted">
          <Sparkles size={12} strokeWidth={1.75} /> Ask Stan
        </p>
        <p className="mt-1 text-[13px] leading-[18px]">Found 3 people, all two steps away. Sam knows all of them.</p>
      </div>
    </div>
  );
}

const FILES = [
  { ext: "CSV", name: "Connections.csv", dx: "-120px", rot: "-8deg", delay: "0s" },
  { ext: "ZIP", name: "instagram.zip", dx: "0px", rot: "4deg", delay: "1.2s" },
  { ext: "JSON", name: "followers.json", dx: "120px", rot: "9deg", delay: "2.4s" },
];

function DropIn() {
  return (
    <div className="relative flex h-full flex-col items-center justify-end overflow-hidden pb-8" aria-hidden>
      <div className="absolute inset-x-0 top-6 flex justify-center">
        {FILES.map((f) => (
          <span
            key={f.ext}
            className="lp-chip-drop absolute inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--lp-hair)] bg-[var(--lp-window)] pl-1.5 pr-3 text-[12px] shadow-sm"
            style={{ ["--dx" as string]: f.dx, ["--rot" as string]: f.rot, animationDelay: f.delay, transform: `translateX(${f.dx}) rotate(${f.rot})` }}
          >
            <span className="num rounded-md bg-surface-2 px-1.5 py-0.5 text-[10px]">{f.ext}</span>
            {f.name}
          </span>
        ))}
      </div>
      <div className="flex h-[118px] w-[min(320px,80%)] flex-col items-center justify-center rounded-[18px] border-[1.5px] border-dashed border-border-strong bg-[var(--lp-window)]/70">
        <Box size={20} strokeWidth={1.5} className="text-muted" />
        <p className="mt-2 text-[13.5px] font-semibold">Drop to import</p>
        <p className="text-[12px] text-muted">LinkedIn and Instagram exports</p>
      </div>
    </div>
  );
}

const FEATURES: { Icon: LucideIcon; label: string; href: string }[] = [
  { Icon: Network, label: "Your web", href: "/explore?demo=1" },
  { Icon: Box, label: "2D & 3D", href: "/explore?demo=1" },
  { Icon: Sparkles, label: "Ask Stan", href: "/ask" },
  { Icon: Users, label: "People to meet", href: "/matches" },
  { Icon: Megaphone, label: "Campaigns", href: "/campaigns" },
  { Icon: Handshake, label: "Warm intros", href: "/ask" },
  { Icon: Send, label: "Outreach", href: "/explore?mode=outreach" },
  { Icon: Building2, label: "Companies", href: "/explore?mode=companies" },
  { Icon: Compass, label: "Gaps", href: "/explore?mode=gaps" },
  { Icon: ShieldCheck, label: "Privacy-first", href: "#faq" },
];

export function YoursSection() {
  return (
    <Container id="privacy" label="yours-title" className="mt-36 md:mt-44">
      <Eyebrow>Stan AI</Eyebrow>
      <Heading id="yours-title" className="mt-3">
        Every intro stays yours to make.
      </Heading>
      <p className="mt-4 max-w-[560px] text-[16px] leading-[26px] text-[var(--lp-body)]">
        Stan Campaigns only points the way. You choose who to ask, what to say, and when. Your files are read in your browser, and
        emails, phone numbers and messages never leave it.
      </p>

      <div className="mt-12 grid gap-4 md:grid-cols-2">
        {[
          { title: "Just ask", body: "Type it or say it. Long, messy, specific: Stan Campaigns gets it.", art: <JustAsk /> },
          { title: "Drop in anything", body: "Your LinkedIn and Instagram exports, as CSV, ZIP or JSON.", art: <DropIn /> },
        ].map((c) => (
          <article key={c.title} className="lp-card overflow-hidden">
            <div className="h-[280px] md:h-[300px]">{c.art}</div>
            <div className="px-6 pb-6">
              <h3 className="text-[17px] font-semibold tracking-[-0.02em]">{c.title}</h3>
              <p className="mt-1 text-[14.5px] leading-[22px] text-[var(--lp-body)]">{c.body}</p>
            </div>
          </article>
        ))}
      </div>

      <ul className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-[16px] border border-[var(--lp-card-border)] bg-[var(--lp-hair)] sm:grid-cols-5">
        {FEATURES.map(({ Icon, label, href }) => (
          <li key={label} className="bg-[var(--lp-card)]"
          >
            <Link
              href={href}
              className="flex h-[104px] flex-col items-center justify-center gap-2.5 text-[13.5px] text-[var(--lp-body)] transition-colors hover:bg-[var(--lp-window)] hover:text-[var(--lp-text)]"
            >
              <Icon size={20} strokeWidth={1.5} aria-hidden />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </Container>
  );
}
