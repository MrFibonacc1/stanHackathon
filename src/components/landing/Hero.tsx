import Link from "next/link";
import { Sparkles } from "lucide-react";
import { CampaignMock } from "./CampaignMock";

const LINES = [
  ["Brand", "campaigns,"],
  ["with", "a", "collaborator"],
  ["one", "friend", "away"],
];

/** Headline that un-blurs word by word (pure CSS, still with reduced motion). */
function BlurHeadline() {
  let i = 0;
  return (
    <h1
      id="hero-title"
      className="text-[40px] font-semibold leading-[44px] tracking-[-0.05em] [text-wrap:balance] sm:text-[60px] sm:leading-[64px] md:text-[76px] md:leading-[80px]"
    >
      {LINES.map((words, l) => (
        <span key={l} className="sm:block">
          {words.map((w) => (
            <span key={w}>
              <span className="lp-word" style={{ ["--i" as string]: i++ }}>
                {w}
              </span>{" "}
            </span>
          ))}
        </span>
      ))}
    </h1>
  );
}

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="mx-auto w-full max-w-[1280px] px-4 pt-14 md:px-10 md:pt-24">
      <div className="mx-auto flex max-w-[920px] flex-col items-center text-center">
        <BlurHeadline />
        <p className="lp-rise mt-5 max-w-[560px] text-[16px] leading-[26px] text-[var(--lp-body)] [animation-delay:700ms] md:text-[18px] md:leading-[28px]">
          Pick a brand campaign, and we match you with a creator you can reach through someone you already know. Film it together, earn
          together.
        </p>
        <div className="lp-rise mt-8 flex flex-col items-center gap-3 [animation-delay:850ms] sm:flex-row sm:gap-5">
          <Link href="/signup?role=creator" className="lp-pill h-12 px-6 text-[16px] md:h-[52px]">
            <Sparkles size={16} aria-hidden />
            Find a campaign <span className="font-normal text-white/60">· it&rsquo;s free</span>
          </Link>
          <Link href="/signup?role=advertiser" className="text-[15px] font-medium text-[var(--lp-text)] underline-offset-4 hover:underline">
            I&rsquo;m a brand →
          </Link>
        </div>
        <Link
          href="/explore?demo=1"
          className="lp-rise mt-4 text-[13px] text-[var(--lp-muted)] underline-offset-4 [animation-delay:950ms] hover:text-[var(--lp-text)] hover:underline"
        >
          or try the demo, no sign-up
        </Link>
      </div>

      {/* product shot on a rounded backdrop */}
      <div className="lp-rise lp-backdrop mx-auto mt-12 rounded-[24px] p-3 [animation-delay:1000ms] sm:p-8 md:mt-16 md:rounded-[32px] md:p-14 md:pb-16">
        <div className="mx-auto max-w-[1080px]">
          <CampaignMock />
        </div>
      </div>
    </section>
  );
}
