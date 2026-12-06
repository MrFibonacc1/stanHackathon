/* eslint-disable @next/next/no-img-element -- hotlinked Unsplash photos, sized by the URL */
import Link from "next/link";
import { ArrowRight, Flame, Heart, Link2, MessageCircle, Play, Sparkles } from "lucide-react";
import { Cover } from "@/components/campaigns/Cover";
import { CountUp } from "./CountUp";
import { FACES, photoUrl } from "./people";
import { Avatar, FaceStack } from "./parts";

const BARS = [18, 22, 20, 30, 34, 48, 62, 88, 100];

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden bg-[var(--sun)]">
      <Doodles />
      <div className="relative mx-auto grid w-full max-w-[1240px] gap-12 px-4 pb-16 pt-10 md:px-10 md:pb-24 md:pt-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center lg:gap-10">
        <div className="animate-rise">
          <p className="inline-flex items-center gap-2 rounded-full border-2 border-[var(--ink)] bg-white px-3 py-1 text-[13px] font-bold">
            <span className="relative flex size-2.5">
              <span className="sc-ping absolute inset-0 rounded-full bg-[var(--hot)]" />
              <span className="relative size-2.5 rounded-full bg-[var(--hot)]" />
            </span>
            For creators and the brands who back them
          </p>
          <h1 id="hero-title" className="mt-6 text-[48px] font-extrabold leading-[0.95] tracking-[-0.05em] [text-wrap:balance] sm:text-[64px] lg:text-[84px]">
            Team up one friend away. Go{" "}
            <span className="sc-mark" style={{ ["--mark" as string]: "var(--pink)" }}>viral</span> together.
          </h1>
          <p className="mt-6 max-w-[520px] text-[18px] leading-[28px] text-[var(--lp-body)] md:text-[20px] md:leading-[30px]">
            We map the people you know, pair you with a creator one intro away for brand campaigns, and show you what&rsquo;s taking off in your niche.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link href="/signup" className="sc-btn sc-btn-ink h-14 px-7 text-[17px]">
              Get started
              <ArrowRight size={19} strokeWidth={2.25} aria-hidden />
            </Link>
            <Link href="/explore?demo=1" className="sc-btn sc-btn-light h-14 px-7 text-[17px]">
              <Play size={17} strokeWidth={2.25} aria-hidden />
              Try the demo
            </Link>
          </div>
          <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3 text-[15px] font-semibold">
            <FaceStack faces={[FACES.lena, FACES.jordan, FACES.ana, FACES.kofi]} size={34} />
            <Link href="/signup?role=creator" className="underline decoration-2 underline-offset-4 hover:decoration-[var(--hot)]">I&rsquo;m a creator</Link>
            <Link href="/signup?role=advertiser" className="underline decoration-2 underline-offset-4 hover:decoration-[var(--hot)]">I&rsquo;m a brand</Link>
          </div>
        </div>

        <Collage />
      </div>
    </section>
  );
}

/** The product in one glance: a video taking off, a matched pair, a campaign, and Ask Stan. */
function Collage() {
  return (
    <div className="animate-rise relative mx-auto w-full max-w-[600px] [animation-delay:120ms]">
      {/* Ask Stan bubble */}
      <div className="sc-float-3 relative z-20 mb-4 ml-auto w-fit max-w-[300px] rotate-[1.5deg] lg:absolute lg:-left-10 lg:-top-6 lg:mb-0 lg:ml-0 lg:rotate-[-3deg]">
        <div className="sc-sticker flex items-start gap-2.5 px-3.5 py-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-[var(--ink)] bg-[var(--lilac)]">
            <Sparkles size={15} strokeWidth={2.25} aria-hidden />
          </span>
          <p className="text-[14px] leading-[19px]">
            <span className="block text-[12px] font-bold uppercase tracking-[0.06em] text-[var(--lp-muted)]">Ask Stan</span>
            Who can introduce me to a food creator?
          </p>
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3 sm:gap-5 lg:pt-14">
        {/* video taking off */}
        <div className="sc-float row-span-2 rotate-[-2deg]">
          <div className="sc-sticker relative overflow-hidden p-0">
            <div className="relative aspect-[9/14]">
              <img
                src={photoUrl(FACES.shoot, 600, 930)}
                alt={FACES.shoot.alt}
                className="absolute inset-0 size-full object-cover"
                loading="eager"
                fetchPriority="high"
              />
              <span aria-hidden className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/75" />
              <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-[var(--hot)] px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-[0.06em] text-white sm:text-[12px]">
                <Flame size={13} strokeWidth={2.5} aria-hidden /> Going viral
              </span>
              <div className="absolute inset-x-0 bottom-0 p-3 text-white sm:p-4">
                <div className="flex items-end gap-[3px]" aria-hidden>
                  {BARS.map((h, i) => (
                    <span key={i} className="sc-grow block w-full rounded-t-[3px] bg-[var(--sun)]" style={{ height: h * 0.34, animationDelay: `${300 + i * 90}ms` }} />
                  ))}
                </div>
                <p className="mt-2.5 text-[12px] font-semibold opacity-85 sm:text-[13px]">Crispy rice, 3 ways</p>
                <p className="lp-head text-[22px] font-extrabold leading-none tracking-[-0.03em] sm:text-[30px]">
                  <CountUp from={1284310} perSecond={37} />
                </p>
                <p className="text-[12px] font-semibold opacity-85">views</p>
              </div>
            </div>
          </div>
          <span className="sc-sticker absolute -right-2 top-[38%] grid size-11 rotate-[8deg] place-items-center rounded-full bg-[var(--pink)] sm:-right-4 sm:size-14" aria-hidden>
            <Heart size={22} strokeWidth={2.5} fill="currentColor" className="text-[var(--hot)]" />
          </span>
        </div>

        {/* matched pair */}
        <div className="sc-float-2 rotate-[2deg]">
          <div className="sc-sticker bg-[var(--sky-soft)] p-3 sm:p-4">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.08em] sm:text-[12px]">Your match</p>
            <div className="mt-2.5 flex items-center">
              <Avatar face={FACES.maya} size={64} className="max-sm:size-[52px]!" />
              <span className="z-10 -mx-2.5 grid size-8 place-items-center rounded-full border-2 border-[var(--ink)] bg-[var(--sun)]" aria-hidden>
                <Link2 size={14} strokeWidth={2.5} />
              </span>
              <Avatar face={FACES.omar} size={64} className="max-sm:size-[52px]!" />
            </div>
            <p className="lp-head mt-2.5 text-[18px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[22px]">Maya + Omar</p>
            <p className="mt-1 flex items-center gap-1.5 text-[12px] font-semibold text-[var(--lp-body)] sm:text-[13px]">
              <Avatar face={FACES.mateo} size={20} decorative className="border" /> via Mateo
            </p>
            <span className="mt-2.5 inline-block rounded-full border-2 border-[var(--ink)] bg-[var(--mint)] px-2 py-0.5 text-[11px] font-bold sm:text-[12px]">+ intro bonus</span>
          </div>
        </div>

        {/* campaign */}
        <div className="sc-float-3 rotate-[-1deg]">
          <div className="sc-sticker overflow-hidden p-0">
            <Cover campaign={{ id: "hero-rice", brand: "Oat & Ember", niche: "creator_media", category: "food" }} variant="header" className="h-[92px] border-b-2 border-[var(--ink)] sm:h-[120px]">
              <div className="absolute inset-0 flex flex-col justify-between p-3 sm:p-4">
                <span className="self-start rounded-full bg-black/25 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] sm:text-[11px]">Food</span>
                <span className="lp-head text-[20px] font-extrabold leading-none tracking-[-0.03em] sm:text-[28px]">Oat &amp; Ember</span>
              </div>
            </Cover>
            <div className="p-3 sm:p-4">
              <p className="text-[13px] font-bold leading-tight sm:text-[15px]">Crispy rice week</p>
              <p className="mt-1 text-[12px] text-[var(--lp-body)] sm:text-[13px]">Teams of 2 · 6 days left</p>
              <p className="lp-head mt-2 text-[20px] font-extrabold leading-none tracking-[-0.03em] sm:text-[26px]">~$380</p>
              <p className="text-[11px] font-semibold text-[var(--lp-muted)] sm:text-[12px]">estimated per creator</p>
            </div>
          </div>
        </div>
      </div>

      {/* comment sticker */}
      <div className="sc-float-2 absolute -bottom-6 left-[18%] z-20 hidden rotate-[-4deg] sm:block">
        <p className="sc-sticker flex items-center gap-2 px-3 py-2 text-[13px] font-semibold">
          <MessageCircle size={15} strokeWidth={2.25} aria-hidden className="text-[var(--hot)]" />
          &ldquo;wait, rice can do THAT?&rdquo;
        </p>
      </div>
    </div>
  );
}

/** Soft shapes in the yellow hero. */
function Doodles() {
  return (
    <svg aria-hidden className="pointer-events-none absolute inset-0 size-full" preserveAspectRatio="xMidYMid slice" viewBox="0 0 1440 900">
      <circle cx="1310" cy="120" r="190" fill="var(--pink)" opacity="0.45" />
      <circle cx="80" cy="820" r="220" fill="var(--sky)" opacity="0.45" />
      <circle cx="760" cy="40" r="90" fill="var(--peach)" opacity="0.7" />
      <path d="M640 760c40-30 90-30 130 0s90 30 130 0" stroke="var(--ink)" strokeWidth="4" fill="none" strokeLinecap="round" opacity="0.18" />
      <path d="M1180 760l14 28 30 4-22 21 6 30-28-15-27 15 5-30-22-21 31-4Z" fill="var(--sun-2)" stroke="var(--ink)" strokeWidth="3" strokeLinejoin="round" opacity="0.5" />
    </svg>
  );
}
