import Link from "next/link";
import { ArrowRight, Play } from "lucide-react";
import { Wordmark } from "@/components/shell/Wordmark";
import { CREDITS, FACES } from "./people";
import { Avatar, Container } from "./parts";

const RING = [FACES.maya, FACES.omar, FACES.lena, FACES.jordan, FACES.ana, FACES.kofi, FACES.zoe, FACES.sam];

export function FinalCta() {
  return (
    <Container label="cta-title" className="pb-8 pt-28 md:pt-36">
      <div className="sc-soft relative overflow-hidden bg-[var(--sun)] px-5 py-14 text-center shadow-[6px_7px_0_var(--ink)] md:px-12 md:py-20">
        <svg aria-hidden className="pointer-events-none absolute inset-0 size-full" preserveAspectRatio="xMidYMid slice" viewBox="0 0 1000 500">
          <circle cx="40" cy="60" r="120" fill="var(--pink)" opacity="0.5" />
          <circle cx="960" cy="460" r="150" fill="var(--sky)" opacity="0.5" />
        </svg>
        <div className="relative">
          <div className="mx-auto flex w-fit flex-wrap justify-center" aria-hidden>
            {RING.map((f, i) => (
              <span key={f.photo} className={i ? "-ml-3" : undefined} style={{ rotate: `${(i % 2 ? 1 : -1) * 6}deg` }}>
                <Avatar face={f} size={52} decorative className="max-sm:size-10!" />
              </span>
            ))}
          </div>
          <h2 id="cta-title" className="mx-auto mt-7 max-w-[760px] text-[40px] font-extrabold leading-[42px] tracking-[-0.045em] [text-wrap:balance] md:text-[68px] md:leading-[68px]">
            Your next viral video starts with a friend.
          </h2>
          <p className="mx-auto mt-5 max-w-[460px] text-[18px] leading-[28px] text-[var(--lp-body)]">
            Free for creators. Brands start without a card.
          </p>
          <div className="mt-9 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
            <Link href="/signup" className="sc-btn sc-btn-ink h-14 px-8 text-[17px]">
              Get started
              <ArrowRight size={19} strokeWidth={2.25} aria-hidden />
            </Link>
            <Link href="/explore?demo=1" className="sc-btn sc-btn-light h-14 px-8 text-[17px]">
              <Play size={17} strokeWidth={2.25} aria-hidden />
              Try the demo
            </Link>
          </div>
        </div>
      </div>
    </Container>
  );
}

export function LandingFooter() {
  return (
    <footer className="mx-auto w-full max-w-[1240px] px-4 pb-10 pt-10 md:px-10">
      <div className="flex flex-col gap-6 border-t-2 border-[var(--ink)] pt-8 md:flex-row md:items-start md:justify-between">
        <div>
          <Wordmark href="/" textClassName="text-[var(--ink)] [&>span]:text-[var(--lp-body)]" />
          <p className="mt-3 max-w-[320px] text-[14px] leading-[21px] text-[var(--lp-body)]">Meet people through people you know, and make videos together.</p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 text-[15px] font-semibold">
          <Link href="/signup?role=creator" className="hover:underline">For creators</Link>
          <Link href="/signup?role=advertiser" className="hover:underline">For brands</Link>
          <Link href="/explore?demo=1" className="hover:underline">Try the demo</Link>
          <Link href="/login" className="hover:underline">Sign in</Link>
        </nav>
      </div>
      <p className="mt-8 text-[12px] leading-[19px] text-[var(--lp-body)]">
        People on this page are sample personas. Photos on{" "}
        <a href="https://unsplash.com" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">Unsplash</a> by{" "}
        {CREDITS.map((c, i) => (
          <span key={c.photo}>
            <a href={c.page} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">{c.by}</a>
            {i < CREDITS.length - 2 ? ", " : i === CREDITS.length - 2 ? " and " : "."}
          </span>
        ))}{" "}
        Dollar amounts are estimates. Trending videos belong to their creators.
      </p>
    </footer>
  );
}
