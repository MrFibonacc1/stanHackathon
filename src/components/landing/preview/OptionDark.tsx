/* Option 4, "Dark premium": near-black, one lime accent, softly glowing product shots. */
import Link from "next/link";
import { ArrowRight, Flame, Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/shell/Wordmark";
import { CountUp } from "../CountUp";
import { FACES } from "../people";
import { LINKS, STEPS, WHY } from "./content";
import { Credits, Photo } from "./kit";
import { VideoRail } from "./VideoRail";

const LIME = "#d4ff3f";
const panel = "rounded-[20px] border border-white/[0.08] bg-white/[0.03]";
const btn = "inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-medium transition-[opacity,background-color]";

export function OptionDark() {
  return (
    <div data-theme="dark" className="pv-root min-h-dvh bg-[#09090b] font-sans text-white">
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#09090b]/80 backdrop-blur-xl">
        <nav aria-label="Main" className="mx-auto flex h-16 max-w-[1200px] items-center gap-6 px-4 md:px-10">
          <Wordmark href="/" />
          <ul className="hidden items-center gap-6 text-[14px] text-white/60 lg:flex">
            <li><a href="#how" className="hover:text-white">How it works</a></li>
            <li><a href="#trending" className="hover:text-white">Trending</a></li>
            <li><Link href={LINKS.brand} className="hover:text-white">For brands</Link></li>
          </ul>
          <div className="ml-auto flex items-center gap-2">
            <Link href={LINKS.login} className="hidden px-3 text-[14px] text-white/60 hover:text-white sm:block">Sign in</Link>
            <Link href={LINKS.start} className="inline-flex h-9 items-center rounded-full px-4 text-[14px] font-medium text-black hover:opacity-90" style={{ background: LIME }}>Get started</Link>
          </div>
        </nav>
      </header>

      <main>
        <section aria-labelledby="h1" className="relative overflow-hidden">
          <div aria-hidden className="pointer-events-none absolute right-[-10%] top-[-20%] h-[700px] w-[700px] rounded-full opacity-[0.16] blur-[120px]" style={{ background: LIME }} />
          <div className="relative mx-auto grid max-w-[1200px] gap-14 px-4 pb-24 pt-16 md:px-10 md:pt-24 lg:grid-cols-[1fr_1fr] lg:items-center">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-white/10 px-3 py-1 text-[13px] text-white/70">
                <span className="relative flex size-2"><span className="pv-ping absolute inset-0 rounded-full" style={{ background: LIME }} /><span className="relative size-2 rounded-full" style={{ background: LIME }} /></span>
                Trend tracker is live
              </p>
              <h1 id="h1" className="mt-6 text-[44px] font-semibold leading-[1.02] tracking-[-0.05em] [text-wrap:balance] md:text-[76px]">
                Collabs, one friend away<span style={{ color: LIME }}>.</span>
              </h1>
              <p className="mt-6 max-w-[500px] text-[17px] leading-[28px] text-white/65 md:text-[19px] md:leading-[30px]">
                We map the people you know, match you with a creator a friend can introduce, and show you what&rsquo;s going viral in your niche.
              </p>
              <div className="mt-9 flex flex-col gap-3 sm:flex-row">
                <Link href={LINKS.start} className={`${btn} text-black hover:opacity-90`} style={{ background: LIME }}>Get started <ArrowRight size={16} aria-hidden /></Link>
                <Link href={LINKS.demo} className={`${btn} border border-white/15 hover:bg-white/5`}>Try the demo</Link>
              </div>
            </div>
            <Shot />
          </div>
        </section>

        <section id="how" aria-labelledby="how-h" className="mx-auto max-w-[1200px] scroll-mt-20 px-4 py-20 md:px-10 md:py-28">
          <Head id="how-h" eyebrow="How it works" title="Three steps. No cold DMs." />
          <ol className="mt-12 grid gap-4 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className={`${panel} p-7`}>
                <span className="text-[14px] font-medium tabular-nums" style={{ color: LIME }}>0{i + 1}</span>
                <h3 className="mt-8 text-[20px] font-semibold tracking-[-0.02em]">{s.title}</h3>
                <p className="mt-2 text-[15px] leading-[23px] text-white/60">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="trending" aria-labelledby="tr-h" className="scroll-mt-20 py-20 md:py-28">
          <div className="mx-auto max-w-[1200px] px-4 md:px-10">
            <Head id="tr-h" eyebrow="Going viral" title="What's taking off right now." lead="Real trending short videos, tracked every few hours." />
          </div>
          <div className="mt-10"><VideoRail variant="dark" /></div>
        </section>

        <section aria-labelledby="why-h" className="mx-auto max-w-[1200px] px-4 py-20 md:px-10 md:py-28">
          <div className="grid gap-6 lg:grid-cols-2">
            <div className={`${panel} p-7 md:p-10`}>
              <Head id="why-h" eyebrow="Why it went viral" title="The hook, the voices, the moments." />
              <dl className="mt-8 divide-y divide-white/[0.08]">
                {WHY.map((w) => (
                  <div key={w.title} className="grid gap-1 py-4 sm:grid-cols-[150px_1fr]">
                    <dt className="text-[14px] font-medium">{w.title}</dt>
                    <dd className="text-[14px] leading-[21px] text-white/60">{w.body}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className={`${panel} flex flex-col p-7 md:p-10`}>
              <p className="flex items-center gap-2 text-[14px] text-white/60"><Sparkles size={15} style={{ color: LIME }} aria-hidden /> Ask Stan</p>
              <p className="ml-auto mt-8 w-fit max-w-[85%] rounded-2xl rounded-br-md bg-white px-4 py-2.5 text-[15px] text-black">Who can introduce me to a food creator?</p>
              <div className="mt-3 max-w-[92%] rounded-2xl rounded-bl-md border border-white/10 bg-white/[0.04] px-4 py-3 text-[15px] leading-[23px]">
                <span className="font-medium">Mateo</span> knows <span className="font-medium">Omar</span> from college. You both post food, and there&rsquo;s a food campaign open now.
                <div className="mt-3 flex items-center gap-2">
                  {[FACES.maya, FACES.mateo, FACES.omar].map((f, i) => (
                    <span key={f.photo} className="flex items-center gap-2">
                      {i > 0 && <span className="h-px w-5" style={{ background: LIME }} />}
                      <Photo face={f} w={64} decorative className="size-7 rounded-full" />
                    </span>
                  ))}
                </div>
              </div>
              <Link href={LINKS.demo} className="mt-auto inline-flex items-center gap-1.5 pt-8 text-[14px] font-medium hover:opacity-80" style={{ color: LIME }}>Try it in the demo <ArrowRight size={15} aria-hidden /></Link>
            </div>
          </div>
        </section>

        <section aria-labelledby="cta-h" className="mx-auto max-w-[1200px] px-4 pb-24 md:px-10">
          <div className="relative overflow-hidden rounded-[28px] border border-white/[0.08] px-6 py-16 text-center md:py-24">
            <div aria-hidden className="pointer-events-none absolute bottom-[-60%] left-1/2 h-[500px] w-[700px] -translate-x-1/2 rounded-full opacity-[0.18] blur-[100px]" style={{ background: LIME }} />
            <h2 id="cta-h" className="relative mx-auto max-w-[640px] text-[34px] font-semibold leading-[1.08] tracking-[-0.045em] md:text-[56px]">Start with the people you know.</h2>
            <p className="relative mt-4 text-[16px] text-white/60">Free for creators. Brands start without a card.</p>
            <div className="relative mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
              <Link href={LINKS.start} className={`${btn} text-black hover:opacity-90`} style={{ background: LIME }}>Get started <ArrowRight size={16} aria-hidden /></Link>
              <Link href={LINKS.demo} className={`${btn} border border-white/15 hover:bg-white/5`}>Try the demo</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto max-w-[1200px] border-t border-white/[0.06] px-4 pb-24 pt-8 md:px-10">
        <Wordmark href="/" />
        <Credits className="mt-5 max-w-[760px] text-white/45" />
      </footer>
    </div>
  );
}

function Head({ id, eyebrow, title, lead }: { id: string; eyebrow: string; title: string; lead?: string }) {
  return (
    <div className="max-w-[620px]">
      <p className="text-[14px] font-medium" style={{ color: LIME }}>{eyebrow}</p>
      <h2 id={id} className="mt-3 text-[30px] font-semibold leading-[1.1] tracking-[-0.04em] [text-wrap:balance] md:text-[44px]">{title}</h2>
      {lead && <p className="mt-4 text-[16px] leading-[26px] text-white/60">{lead}</p>}
    </div>
  );
}

function Shot() {
  return (
    <div className="relative">
      <div aria-hidden className="pointer-events-none absolute inset-8 rounded-[40px] opacity-25 blur-[60px]" style={{ background: LIME }} />
      <div className="relative grid grid-cols-[1fr_1.1fr] gap-3 md:gap-4">
        <figure className="relative row-span-2 overflow-hidden rounded-[20px] border border-white/10">
          <Photo face={FACES.shoot} w={600} h={900} eager className="absolute inset-0 size-full" />
          <span aria-hidden className="absolute inset-0 bg-gradient-to-b from-black/10 via-transparent to-black/80" />
          <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-[12px] backdrop-blur-md" style={{ color: LIME }}><Flame size={13} aria-hidden /> Going viral</span>
          <figcaption className="absolute inset-x-0 bottom-0 p-4">
            <p className="text-[12px] text-white/70">Crispy rice, 3 ways</p>
            <p className="text-[22px] font-semibold tracking-[-0.03em] tabular-nums md:text-[30px]"><CountUp from={1284310} perSecond={23} /></p>
            <p className="text-[12px] text-white/70">views</p>
          </figcaption>
          <div className="aspect-[9/15]" />
        </figure>
        <Card>
          <p className="text-[12px] text-white/50">Your match</p>
          <div className="mt-3 flex items-center">
            <Photo face={FACES.maya} w={112} eager className="size-11 rounded-full ring-2 ring-[#141416] md:size-14" />
            <span className="h-px w-4 md:w-6" style={{ background: LIME, boxShadow: `0 0 12px ${LIME}` }} />
            <Photo face={FACES.omar} w={112} eager className="size-11 rounded-full ring-2 ring-[#141416] md:size-14" />
          </div>
          <p className="mt-3 text-[16px] font-semibold md:text-[19px]">Maya &amp; Omar</p>
          <p className="text-[12px] text-white/55 md:text-[13px]">via Mateo · intro bonus</p>
        </Card>
        <Card>
          <p className="text-[12px] text-white/50">Oat &amp; Ember · Food</p>
          <p className="mt-1 text-[14px] font-medium md:text-[15px]">Crispy rice week</p>
          <p className="mt-4 text-[26px] font-semibold tracking-[-0.03em] md:text-[34px]" style={{ color: LIME }}>~$380</p>
          <p className="text-[12px] text-white/55">estimated per creator</p>
        </Card>
      </div>
    </div>
  );
}

function Card({ children }: { children: ReactNode }) {
  return <div className="rounded-[20px] border border-white/10 bg-[#141416]/90 p-4 backdrop-blur-md md:p-5">{children}</div>;
}
