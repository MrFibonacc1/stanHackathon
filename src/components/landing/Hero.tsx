import Link from "next/link";
import { AppMock } from "./AppMock";
import { EntryButtons } from "./EntryChoice";

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="mx-auto w-full max-w-[1180px] px-4 max-md:overflow-x-clip pt-14 md:px-10 md:pt-24">
      <div className="mx-auto flex max-w-[860px] flex-col items-center text-center">
        <h1
          id="hero-title"
          className="animate-rise text-[40px] font-semibold leading-[44px] tracking-[-0.055em] sm:text-[56px] sm:leading-[62px] md:text-[72px] md:leading-[80px] md:tracking-[-0.06em]"
        >
          Meet anyone through
          <br className="hidden sm:inline" />{" "}
          the people you know
        </h1>
        <p className="animate-rise mt-5 max-w-[600px] text-[16px] leading-[26px] text-[var(--lp-body)] [animation-delay:80ms] md:text-[18px] md:leading-[28px]">
          Stan Campaigns maps everyone you know and everyone they know, finds the warmest path to anyone, and pairs you with paid
          brand collabs one friend away.
        </p>
        <EntryButtons className="animate-rise mt-9 [animation-delay:160ms]" />
        <p className="animate-rise mt-4 text-[14px] text-[var(--lp-body)] [animation-delay:200ms]">
          Free for creators ·{" "}
          <Link href="/explore?demo=1" className="underline-offset-4 hover:text-[var(--lp-text)] hover:underline">
            explore the demo web
          </Link>
        </p>
      </div>

      {/* product preview */}
      <div className="animate-rise relative mx-auto mt-14 max-w-[1100px] [animation-delay:260ms] md:mt-20">
        <div
          aria-hidden
          className="lp-glow pointer-events-none absolute -inset-x-4 -inset-y-6 rounded-[40px] blur-3xl md:-inset-10"
          style={{
            background: "radial-gradient(60% 60% at 25% 30%, var(--lp-glow-a), transparent 70%), radial-gradient(50% 55% at 80% 75%, var(--lp-glow-b), transparent 70%)",
          }}
        />
        <div className="relative rounded-[24px] border-[0.5px] border-[var(--lp-frame-border)] bg-[var(--lp-window)] p-2">
          <div
            className="relative overflow-hidden rounded-[18px] px-3 pb-0 pt-6 sm:px-8 sm:pt-10 md:px-12 md:pt-14"
            style={{
              background:
                "radial-gradient(120% 70% at 50% 120%, var(--lp-hill-2) 0%, var(--lp-hill-1) 35%, transparent 60%), linear-gradient(180deg, var(--lp-sky-1) 0%, var(--lp-sky-2) 70%)",
            }}
          >
            <div className="relative -mb-px translate-y-0">
              <AppMock />
            </div>
            <div className="h-6 sm:h-10 md:h-12" />
          </div>
        </div>
      </div>
    </section>
  );
}
