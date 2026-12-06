/* Option 1, "Clean light": white, one blue accent, Inter, a bento of real UI cards. */
import Link from "next/link";
import { ArrowRight, Check, FileArchive, Flame, Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import { Cover } from "@/components/campaigns/Cover";
import { Wordmark } from "@/components/shell/Wordmark";
import { CountUp } from "../CountUp";
import { FACES } from "../people";
import { LINKS, STEPS, WHY } from "./content";
import { pvInter } from "./fonts";
import { Credits, Photo } from "./kit";
import { VideoRail } from "./VideoRail";

const ACCENT = "#2563eb";
const card = "rounded-2xl border border-black/[0.07] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_24px_-12px_rgba(0,0,0,0.08)]";

export function OptionClean() {
  return (
    <div data-theme="light" className={`pv-root ${pvInter.variable} min-h-dvh bg-white text-[#0b0b0c] [font-family:var(--font-pv-inter)]`}>
      <header className="sticky top-0 z-40 border-b border-black/[0.06] bg-white/80 backdrop-blur-xl">
        <nav aria-label="Main" className="mx-auto flex h-16 max-w-[1200px] items-center gap-6 px-4 md:px-10">
          <Wordmark href="/" />
          <ul className="hidden items-center gap-6 text-[14px] text-[#55555b] lg:flex">
            <li><a href="#how" className="hover:text-[#0b0b0c]">How it works</a></li>
            <li><a href="#trending" className="hover:text-[#0b0b0c]">Trending</a></li>
            <li><Link href={LINKS.brand} className="hover:text-[#0b0b0c]">For brands</Link></li>
          </ul>
          <div className="ml-auto flex items-center gap-2">
            <Link href={LINKS.login} className="hidden px-3 text-[14px] text-[#55555b] hover:text-[#0b0b0c] sm:block">Sign in</Link>
            <Link href={LINKS.start} className="inline-flex h-9 items-center rounded-full bg-[#0b0b0c] px-4 text-[14px] font-medium text-white hover:bg-[#2a2a2e]">Get started</Link>
          </div>
        </nav>
      </header>

      <main>
        {/* hero */}
        <section aria-labelledby="h1" className="relative" style={{ background: `radial-gradient(60% 50% at 50% 0%, ${ACCENT}14, transparent 70%)` }}>
          <div className="mx-auto max-w-[1200px] px-4 pb-20 pt-16 md:px-10 md:pb-28 md:pt-24">
            <div className="mx-auto max-w-[800px] text-center">
              <p className="mx-auto inline-flex items-center gap-2 rounded-full border border-black/[0.08] bg-white px-3 py-1 text-[13px] text-[#55555b]">
                <span className="size-1.5 rounded-full" style={{ background: ACCENT }} /> For creators and brands
              </p>
              <h1 id="h1" className="mt-6 text-[40px] font-semibold leading-[1.05] tracking-[-0.045em] [text-wrap:balance] md:text-[68px]">
                Make videos with people one friend away.
              </h1>
              <p className="mx-auto mt-5 max-w-[560px] text-[17px] leading-[27px] text-[#55555b] md:text-[19px] md:leading-[30px]">
                We map the people you know, match you with a creator a friend can introduce, and show you what&rsquo;s trending in your niche.
              </p>
              <div className="mt-9 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
                <Link href={LINKS.start} className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#0b0b0c] px-6 text-[15px] font-medium text-white hover:bg-[#2a2a2e]">
                  Get started <ArrowRight size={16} aria-hidden />
                </Link>
                <Link href={LINKS.demo} className="inline-flex h-12 items-center justify-center rounded-full border border-black/[0.1] bg-white px-6 text-[15px] font-medium hover:bg-black/[0.03]">
                  Try the demo
                </Link>
              </div>
            </div>
            <Bento />
          </div>
        </section>

        {/* how it works */}
        <section id="how" aria-labelledby="how-h" className="mx-auto max-w-[1200px] scroll-mt-20 px-4 py-20 md:px-10 md:py-28">
          <Head id="how-h" eyebrow="How it works" title="From your contacts to your next collab in three steps." />
          <ol className="mt-12 grid gap-4 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className={`${card} flex flex-col p-6`}>
                <span className="text-[13px] font-medium" style={{ color: ACCENT }}>0{i + 1}</span>
                <h3 className="mt-3 text-[19px] font-semibold tracking-[-0.02em]">{s.title}</h3>
                <p className="mt-1.5 text-[15px] leading-[23px] text-[#55555b]">{s.body}</p>
                <div className="mt-6 flex flex-1 items-end" aria-hidden>{[<Files key="f" />, <Path key="p" />, <Pair key="t" />][i]}</div>
              </li>
            ))}
          </ol>
        </section>

        {/* matched one friend away */}
        <section aria-labelledby="match-h" className="bg-[#f7f7f8]">
          <div className="mx-auto grid max-w-[1200px] gap-12 px-4 py-20 md:px-10 md:py-28 lg:grid-cols-2 lg:items-center">
            <div>
              <Head id="match-h" eyebrow="Matched one friend away" title="Your next collaborator is a friend of a friend." lead="Cold DMs get ignored. A mutual intro gets a yes. We find creators who share a friend with you, and team you up for brand campaigns." />
              <ul className="mt-7 space-y-3 text-[15px]">
                {["The warmest path to anyone you want to meet", "Ask Stan who can introduce you", "An intro bonus when a mutual brings you together"].map((p) => (
                  <li key={p} className="flex gap-3"><Check size={18} className="mt-0.5 shrink-0" style={{ color: ACCENT }} aria-hidden />{p}</li>
                ))}
              </ul>
            </div>
            <div className={`${card} p-6 md:p-8`}>
              <ol className="flex items-start justify-between gap-2" aria-label="Intro path: you, Mateo, Omar">
                {[{ f: FACES.maya, r: "You" }, { f: FACES.mateo, r: "Friend" }, { f: FACES.omar, r: "Creator" }].map((p, i) => (
                  <li key={p.r} className="flex flex-1 flex-col items-center text-center">
                    <div className="relative flex w-full justify-center">
                      {i > 0 && <span aria-hidden className="absolute right-1/2 top-1/2 h-px w-full -translate-y-1/2" style={{ background: ACCENT }} />}
                      <Photo face={p.f} w={144} className="relative size-16 rounded-full ring-4 ring-white md:size-[72px]" decorative />
                    </div>
                    <p className="mt-3 text-[15px] font-semibold">{p.f.name}</p>
                    <p className="text-[13px] text-[#6b6b70]">{p.r}</p>
                  </li>
                ))}
              </ol>
              <div className="mt-8 rounded-xl bg-[#f7f7f8] p-4">
                <p className="flex items-center gap-1.5 text-[12px] text-[#6b6b70]"><Sparkles size={13} style={{ color: ACCENT }} aria-hidden /> Ask Stan</p>
                <p className="mt-2 text-[15px] leading-[23px]">Mateo knows Omar from college. You both post food. Want me to draft the intro?</p>
              </div>
            </div>
          </div>
        </section>

        {/* trending */}
        <section id="trending" aria-labelledby="tr-h" className="scroll-mt-20 py-20 md:py-28">
          <div className="mx-auto max-w-[1200px] px-4 md:px-10">
            <Head id="tr-h" eyebrow="Going viral" title="See what's taking off in your niche." lead="Real trending short videos, tracked every few hours." />
          </div>
          <div className="mt-10"><VideoRail variant="light" /></div>
          <div className="mx-auto mt-14 max-w-[1200px] px-4 md:px-10">
            <div className={`${card} grid gap-8 p-6 md:grid-cols-[0.8fr_1.2fr] md:p-10`}>
              <div>
                <h3 className="text-[24px] font-semibold tracking-[-0.03em] md:text-[30px]">Why it went viral</h3>
                <p className="mt-2 text-[15px] leading-[23px] text-[#55555b]">Pick a trending video. We break down what made people stay, then turn it into tips and a script for you.</p>
              </div>
              <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                {WHY.map((w) => (
                  <div key={w.title} className="border-t border-black/[0.07] pt-4">
                    <dt className="text-[14px] font-semibold">{w.title}</dt>
                    <dd className="mt-1 text-[14px] leading-[21px] text-[#55555b]">{w.body}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>

        {/* CTA */}
        <section aria-labelledby="cta-h" className="mx-auto max-w-[1200px] px-4 pb-24 md:px-10">
          <div className="rounded-3xl border border-black/[0.07] px-6 py-14 text-center md:py-20" style={{ background: `radial-gradient(70% 90% at 50% 100%, ${ACCENT}12, transparent 70%), #fff` }}>
            <h2 id="cta-h" className="mx-auto max-w-[640px] text-[32px] font-semibold leading-[1.1] tracking-[-0.04em] md:text-[48px]">Start with the people you know.</h2>
            <p className="mt-4 text-[16px] text-[#55555b]">Free for creators. Brands start without a card.</p>
            <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
              <Link href={LINKS.start} className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#0b0b0c] px-6 text-[15px] font-medium text-white hover:bg-[#2a2a2e]">Get started <ArrowRight size={16} aria-hidden /></Link>
              <Link href={LINKS.demo} className="inline-flex h-12 items-center justify-center rounded-full border border-black/[0.1] px-6 text-[15px] font-medium hover:bg-black/[0.03]">Try the demo</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-black/[0.06]">
        <div className="mx-auto max-w-[1200px] px-4 pb-24 pt-10 md:px-10">
          <Wordmark href="/" />
          <Credits className="mt-6 max-w-[760px] text-[#6b6b70]" />
        </div>
      </footer>
    </div>
  );
}

function Head({ id, eyebrow, title, lead }: { id: string; eyebrow: string; title: string; lead?: string }) {
  return (
    <div className="max-w-[620px]">
      <p className="text-[14px] font-medium" style={{ color: ACCENT }}>{eyebrow}</p>
      <h2 id={id} className="mt-3 text-[30px] font-semibold leading-[1.12] tracking-[-0.035em] [text-wrap:balance] md:text-[42px]">{title}</h2>
      {lead && <p className="mt-4 text-[16px] leading-[26px] text-[#55555b]">{lead}</p>}
    </div>
  );
}

function Bento() {
  return (
    <div className="mx-auto mt-14 max-w-[1040px] md:mt-20">
      <div className="rounded-[28px] border border-black/[0.06] bg-[#f7f7f8] p-2.5 md:p-4">
        <div className="grid grid-cols-2 gap-2.5 md:gap-4 lg:grid-cols-[1fr_1.25fr_1fr]">
          <figure className="relative row-span-2 min-h-[280px] overflow-hidden rounded-2xl lg:col-start-1 lg:row-start-1">
            <Photo face={FACES.shoot} w={640} h={900} eager className="absolute inset-0 size-full" />
            <span aria-hidden className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/70" />
            <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-[12px] font-medium"><Flame size={13} className="text-[#e5484d]" aria-hidden /> Trending</span>
            <figcaption className="absolute inset-x-0 bottom-0 p-4 text-white">
              <p className="text-[12px] text-white/80">Crispy rice, 3 ways</p>
              <p className="text-[22px] font-semibold tracking-[-0.03em] tabular-nums md:text-[28px]"><CountUp from={1284310} perSecond={23} /></p>
              <p className="text-[12px] text-white/80">views</p>
            </figcaption>
          </figure>
          <Mini className="lg:col-start-2 lg:row-start-1">
            <p className="text-[12px] text-[#6b6b70]">Your match</p>
            <div className="mt-3 flex">
              <Photo face={FACES.maya} w={104} eager className="size-10 rounded-full ring-2 ring-white md:size-12" />
              <Photo face={FACES.omar} w={104} eager className="-ml-3 size-10 rounded-full ring-2 ring-white md:size-12" />
            </div>
            <p className="mt-3 text-[15px] font-semibold md:text-[18px]">Maya &amp; Omar</p>
            <p className="mt-0.5 text-[12px] text-[#6b6b70] md:text-[13px]">via Mateo · intro bonus</p>
          </Mini>
          <div className="flex flex-col overflow-hidden rounded-2xl border border-black/[0.06] bg-white lg:col-start-3 lg:row-span-2 lg:row-start-1">
            <Cover campaign={{ id: "pv1-rice", brand: "Oat & Ember", niche: "creator_media", category: "food" }} variant="header" className="h-16 md:h-28 lg:h-36">
              <span className="absolute bottom-2.5 left-3 text-[15px] font-semibold md:left-4 md:text-[20px]">Oat &amp; Ember</span>
            </Cover>
            <div className="p-3.5 md:p-5">
              <p className="text-[13px] font-medium md:text-[15px]">Crispy rice week</p>
              <p className="text-[11px] text-[#6b6b70] md:text-[13px]">Food · teams of 2</p>
              <p className="mt-3 text-[22px] font-semibold tracking-[-0.03em] md:mt-5 md:text-[30px]">~$380</p>
              <p className="text-[11px] text-[#6b6b70] md:text-[12px]">estimated per creator</p>
            </div>
          </div>
          <Mini className="col-span-2 lg:col-span-1 lg:col-start-2 lg:row-start-2">
            <p className="flex items-center gap-1.5 text-[12px] text-[#6b6b70]"><Sparkles size={13} style={{ color: ACCENT }} aria-hidden /> Ask Stan</p>
            <p className="ml-auto mt-3 w-fit max-w-[85%] rounded-2xl rounded-br-md bg-[#0b0b0c] px-3.5 py-2 text-[13px] text-white md:text-[14px]">Who can introduce me to a food creator?</p>
            <p className="mt-2 max-w-[92%] rounded-2xl rounded-bl-md bg-[#f2f2f4] px-3.5 py-2 text-[13px] md:text-[14px]">Mateo knows Omar from college. Want me to draft the intro?</p>
          </Mini>
        </div>
      </div>
    </div>
  );
}

function Mini({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-black/[0.06] bg-white p-3.5 md:p-5 ${className ?? ""}`}>{children}</div>;
}

function Files() {
  return (
    <div className="w-full space-y-2">
      {["linkedin-export.zip", "instagram-export.zip"].map((f) => (
        <div key={f} className="flex items-center gap-2.5 rounded-lg border border-black/[0.07] px-3 py-2 text-[13px]">
          <FileArchive size={15} className="text-[#6b6b70]" />
          <span className="flex-1 truncate">{f}</span>
          <Check size={14} style={{ color: ACCENT }} />
        </div>
      ))}
      <div className="h-1.5 overflow-hidden rounded-full bg-black/[0.06]"><div className="h-full w-[80%] rounded-full" style={{ background: ACCENT }} /></div>
    </div>
  );
}

function Path() {
  return (
    <div className="flex w-full items-center justify-between rounded-lg border border-black/[0.07] px-3 py-3">
      {[FACES.maya, FACES.mateo, FACES.omar].map((f, i) => (
        <span key={f.photo} className="flex flex-1 items-center">
          {i > 0 && <span className="mx-1.5 h-px flex-1" style={{ background: ACCENT }} />}
          <Photo face={f} w={72} className="size-9 rounded-full" decorative />
        </span>
      ))}
    </div>
  );
}

function Pair() {
  return (
    <div className="flex w-full items-center gap-3 rounded-lg border border-black/[0.07] px-3 py-3">
      <span className="flex">
        <Photo face={FACES.zoe} w={72} className="size-9 rounded-full ring-2 ring-white" decorative />
        <Photo face={FACES.kofi} w={72} className="-ml-2 size-9 rounded-full ring-2 ring-white" decorative />
      </span>
      <span className="text-[13px]"><span className="font-semibold">Zoe &amp; Kofi</span><br /><span className="text-[#6b6b70]">Glow week · ~$520 est.</span></span>
    </div>
  );
}
