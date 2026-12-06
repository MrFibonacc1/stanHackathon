import Link from "next/link";
import { Sparkles } from "lucide-react";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { Wordmark } from "@/components/shell/Wordmark";
import { AppMock } from "./AppMock";
import { Container } from "./parts";

export function FinalCta() {
  return (
    <Container label="cta-title" className="mt-36 md:mt-44">
      <div className="lp-card relative grid overflow-hidden rounded-[24px] md:min-h-[420px] md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="relative z-10 flex flex-col justify-center p-7 md:p-12">
          <h2 id="cta-title" className="text-[30px] font-semibold leading-[36px] tracking-[-0.045em] md:text-[40px] md:leading-[46px]">
            Start with the people you know.
          </h2>
          <p className="mt-3 max-w-[380px] text-[16px] leading-[25px] text-[var(--lp-body)]">
            Two exports, a minute in your browser, and your whole web is ready to ask.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-4">
            <Link href="/upload" className="lp-pill h-12 px-6 text-[16px]">
              <Sparkles size={17} strokeWidth={1.75} aria-hidden />
              Build your web
            </Link>
            <Link href="/explore?demo=1" className="text-[14px] text-[var(--lp-body)] hover:text-[var(--lp-text)]">
              Try the demo
            </Link>
          </div>
        </div>
        <div className="relative h-[280px] md:h-auto" aria-hidden>
          <div className="pointer-events-none absolute left-6 top-2 w-[880px] md:left-0 md:top-12">
            <AppMock />
          </div>
        </div>
      </div>
    </Container>
  );
}

const ROW_A = [
  { href: "/upload", label: "Build your web" },
  { href: "/explore?demo=1", label: "Try the demo" },
  { href: "/ask", label: "Ask Stan" },
  { href: "/matches", label: "People to meet" },
  { href: "/campaigns", label: "Campaigns" },
];
const ROW_B = [
  { href: "#how", label: "How it works" },
  { href: "#faq", label: "FAQ" },
  { href: "https://github.com/MrFibonacc1/stanHackathon", label: "GitHub" },
  { href: "https://devpost.com", label: "Devpost" },
];
const TICKS = ["you", "1st", "2nd", "3rd", "4th", "5th", "6th"];

function Pill({ href, label }: { href: string; label: string }) {
  const ext = href.startsWith("http");
  return (
    <Link
      href={href}
      {...(ext ? { target: "_blank", rel: "noreferrer" } : {})}
      className="inline-flex h-8 items-center rounded-[8px] border border-[var(--lp-hair)] bg-[var(--lp-window)] px-3 text-[12.5px] text-[var(--lp-body)] transition-colors hover:border-[var(--lp-frame-border)] hover:text-[var(--lp-text)]"
    >
      {label}
    </Link>
  );
}

export function LandingFooter() {
  return (
    <footer className="relative mt-36 overflow-hidden md:mt-44">
      <div className="mx-auto max-w-[1180px] px-4 md:px-10">
        <Wordmark href="/" size="sm" />
      </div>

      {/* timeline ruler: degrees of separation */}
      <div className="relative mt-8 border-t border-[var(--lp-hair)]">
        <div className="mx-auto max-w-[1180px] px-4 md:px-10">
          <div className="relative h-7" aria-hidden>
            <div
              className="absolute inset-x-0 top-0 h-2"
              style={{
                backgroundImage: "repeating-linear-gradient(90deg, var(--lp-hair) 0 1px, transparent 1px 12px)",
              }}
            />
            <div className="absolute inset-x-0 top-0 flex justify-between">
              {TICKS.map((t) => (
                <span key={t} className="flex flex-col items-start">
                  <span className="h-3.5 w-px bg-[var(--lp-frame-border)]" />
                  <span className="num mt-1 text-[10.5px] text-[var(--lp-muted)]">{t}</span>
                </span>
              ))}
            </div>
          </div>
          <nav aria-label="Footer" className="mt-6 space-y-2.5">
            <div className="flex flex-wrap gap-2 md:pl-[14%]">
              {ROW_A.map((l) => (
                <Pill key={l.label} {...l} />
              ))}
            </div>
            <div className="flex flex-wrap gap-2 md:pl-[30%]">
              {ROW_B.map((l) => (
                <Pill key={l.label} {...l} />
              ))}
            </div>
          </nav>
        </div>
      </div>

      <div aria-hidden className="pointer-events-none mt-6 flex justify-center overflow-hidden">
        <span className="lp-outline-word block translate-y-[6%] font-display text-[56vw] md:text-[clamp(260px,38vw,520px)]">
          Stan Campaigns
        </span>
      </div>

      <div className="relative border-t border-[var(--lp-hair)]">
        <div className="mx-auto flex h-16 max-w-[1180px] items-center justify-between gap-4 px-4 md:px-10">
          <p className="text-[13px] text-[var(--lp-muted)]">© Stan Campaigns 2026</p>
          <ThemeToggle />
        </div>
      </div>
    </footer>
  );
}
