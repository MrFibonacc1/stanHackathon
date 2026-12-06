import Link from "next/link";
import { Sparkles } from "lucide-react";
import { Wordmark } from "@/components/shell/Wordmark";
import { Container } from "./parts";
import { CREDITS } from "./people";
import { Reveal } from "./Reveal";

export function FinalCta() {
  return (
    <Container label="cta-title" className="mt-28 md:mt-40">
      <Reveal className="mx-auto flex max-w-[720px] flex-col items-center text-center">
        <h2 id="cta-title" className="text-[34px] font-semibold leading-[40px] tracking-[-0.045em] md:text-[52px] md:leading-[58px]">
          Pick a campaign. <span className="text-[var(--lp-muted)]">Bring a friend of a friend.</span>
        </h2>
        <p className="mt-4 max-w-[460px] text-[16px] leading-[25px] text-[var(--lp-body)]">
          New brand campaigns every week, each with a collaborator you can reach through someone you know.
        </p>
        <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:gap-5">
          <Link href="/signup?role=creator" className="lp-pill h-12 px-6 text-[16px]">
            <Sparkles size={16} aria-hidden />
            Find a campaign <span className="font-normal text-white/60">· it&rsquo;s free</span>
          </Link>
          <Link href="/explore?demo=1" className="text-[15px] font-medium underline-offset-4 hover:underline">
            Try the demo →
          </Link>
        </div>
      </Reveal>
    </Container>
  );
}

const LINKS = [
  { href: "/signup?role=creator", label: "For creators" },
  { href: "/signup?role=advertiser", label: "For brands" },
  { href: "/explore?demo=1", label: "Try the demo" },
  { href: "#how", label: "How it works" },
  { href: "/login", label: "Sign in" },
  { href: "https://github.com/MrFibonacc1/stanHackathon", label: "GitHub" },
];

export function LandingFooter() {
  return (
    <footer className="mt-28 border-t border-[var(--lp-hair)] md:mt-40">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 py-10 md:px-10">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <Wordmark href="/" size="sm" />
          <nav aria-label="Footer">
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {LINKS.map((l) => {
                const ext = l.href.startsWith("http");
                return (
                  <li key={l.label}>
                    <Link
                      href={l.href}
                      {...(ext ? { target: "_blank", rel: "noreferrer" } : {})}
                      className="text-[14px] text-[var(--lp-body)] hover:text-[var(--lp-text)]"
                    >
                      {l.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
        <div className="flex flex-col gap-2 text-[12px] leading-[18px] text-[var(--lp-muted)]">
          <p>Sample personas and campaigns for illustration. All amounts are estimates. Trending videos belong to their creators.</p>
          <p>
            Photos from Unsplash (Unsplash License):{" "}
            {CREDITS.map((c, i) => (
              <span key={c.by}>
                <a href={c.page} target="_blank" rel="noreferrer" className="underline-offset-2 hover:text-[var(--lp-text)] hover:underline">
                  {c.by}
                </a>
                {i < CREDITS.length - 1 ? ", " : "."}
              </span>
            ))}
          </p>
          <p>© Stan Campaigns 2026</p>
        </div>
      </div>
    </footer>
  );
}
