/* Option 3, "Editorial": big serif type, generous whitespace, photo-led, minimal colour. */
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Wordmark } from "@/components/shell/Wordmark";
import { FACES } from "../people";
import { LINKS, STEPS, STORIES, WHY } from "./content";
import { Credits, Photo } from "./kit";
import { VideoRail } from "./VideoRail";

const serif = "font-[family-name:var(--font-display)] font-normal";
const RUST = "#c2410c";

export function OptionEditorial() {
  return (
    <div data-theme="light" className="pv-root min-h-dvh bg-[#f6f4ef] font-sans text-[#111]">
      <header className="mx-auto flex h-20 max-w-[1240px] items-center gap-6 px-4 md:px-10">
        <Wordmark href="/" />
        <ul className="hidden items-center gap-7 text-[14px] lg:flex">
          <li><a href="#how" className="hover:opacity-60">How it works</a></li>
          <li><a href="#trending" className="hover:opacity-60">Trending</a></li>
          <li><Link href={LINKS.brand} className="hover:opacity-60">For brands</Link></li>
        </ul>
        <div className="ml-auto flex items-center gap-5 text-[14px]">
          <Link href={LINKS.login} className="hidden hover:opacity-60 sm:block">Sign in</Link>
          <Link href={LINKS.start} className="border-b border-[#111] pb-0.5 font-medium hover:opacity-60">Get started</Link>
        </div>
      </header>

      <main>
        <section aria-labelledby="h1" className="mx-auto grid max-w-[1240px] gap-12 border-t border-[#111]/15 px-4 pb-24 pt-12 md:px-10 md:pt-20 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
          <div className="flex flex-col">
            <p className="text-[12px] uppercase tracking-[0.14em] text-[#6f6a60]">For creators and brands</p>
            <h1 id="h1" className={`${serif} mt-6 text-[56px] leading-[0.98] tracking-[-0.02em] md:text-[104px]`}>
              Friends of friends make the <em style={{ color: RUST }}>best</em> videos.
            </h1>
            <p className="mt-8 max-w-[460px] text-[17px] leading-[28px] text-[#3d3a34]">
              Stan maps the people you know and pairs you with a creator one intro away. Then it shows you what&rsquo;s trending, and why.
            </p>
            <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4">
              <Link href={LINKS.start} className="inline-flex h-12 items-center bg-[#111] px-7 text-[15px] font-medium text-[#f6f4ef] hover:bg-[#333]">Get started</Link>
              <Link href={LINKS.demo} className="inline-flex items-center gap-1 border-b border-[#111] pb-0.5 text-[15px] hover:opacity-60">Try the demo <ArrowUpRight size={15} aria-hidden /></Link>
            </div>
          </div>
          <figure className="relative">
            <div className="grid grid-cols-2 gap-3 md:gap-4">
              <Photo face={FACES.maya} w={520} h={700} eager className="aspect-[5/7] w-full" />
              <Photo face={FACES.omar} w={520} h={700} eager className="mt-12 aspect-[5/7] w-full md:mt-20" />
            </div>
            <div className="mt-4 w-[62%] bg-[#f6f4ef] p-2 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.35)] md:absolute md:-bottom-8 md:left-[24%] md:mt-0 md:w-[46%]">
              <div className="relative aspect-[4/3]">
                <Photo face={FACES.shoot} w={480} h={360} decorative eager className="absolute inset-0 size-full" />
              </div>
              <p className="px-1 pt-2 text-[11px] uppercase tracking-[0.12em] text-[#6f6a60]">Their first video · 1.3M views</p>
            </div>
            <figcaption className="mt-4 text-[13px] md:mt-14 text-[#6f6a60]">Maya and Omar, introduced by Mateo. Sample personas.</figcaption>
          </figure>
        </section>

        <section id="how" aria-labelledby="how-h" className="mx-auto max-w-[1240px] scroll-mt-10 px-4 py-20 md:px-10 md:py-28">
          <h2 id="how-h" className={`${serif} text-[44px] leading-none md:text-[72px]`}>How it works</h2>
          <ol className="mt-12 grid border-t border-[#111]/15 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="border-b border-[#111]/15 py-8 md:border-b-0 md:border-r md:px-8 md:first:pl-0 md:last:border-r-0">
                <span className={`${serif} text-[56px] leading-none`} style={{ color: i === 2 ? RUST : undefined }}>0{i + 1}</span>
                <h3 className="mt-6 text-[19px] font-medium">{s.title}</h3>
                <p className="mt-2 max-w-[320px] text-[15px] leading-[24px] text-[#3d3a34]">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="trending" aria-labelledby="tr-h" className="scroll-mt-10 border-y border-[#111]/15 bg-[#efece5] py-20 md:py-28">
          <div className="mx-auto grid max-w-[1240px] gap-8 px-4 md:px-10 lg:grid-cols-2 lg:items-end">
            <h2 id="tr-h" className={`${serif} text-[44px] leading-none md:text-[72px]`}>What&rsquo;s going <em>viral</em> this week</h2>
            <p className="max-w-[440px] text-[16px] leading-[26px] text-[#3d3a34] lg:justify-self-end">Real trending short videos from the niches we track. Open any one and we break down the first ten seconds, every voice and every moment.</p>
          </div>
          <div className="mt-12"><VideoRail variant="editorial" speed={7} /></div>
          <dl className="mx-auto mt-14 grid max-w-[1240px] gap-x-10 gap-y-6 px-4 sm:grid-cols-2 md:px-10 lg:grid-cols-4">
            {WHY.map((w) => (
              <div key={w.title} className="border-t border-[#111] pt-4">
                <dt className="text-[12px] uppercase tracking-[0.14em]">{w.title}</dt>
                <dd className="mt-2 text-[15px] leading-[23px] text-[#3d3a34]">{w.body}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="q-h" className="mx-auto grid max-w-[1240px] gap-10 px-4 py-20 md:px-10 md:py-28 lg:grid-cols-[0.7fr_1.3fr] lg:items-center">
          <h2 id="q-h" className="sr-only">A sample story</h2>
          <Photo face={STORIES[2].f} w={600} h={720} className="aspect-[5/6] w-full max-w-[420px]" />
          <figure>
            <blockquote className={`${serif} text-[34px] leading-[1.15] md:text-[52px]`}>&ldquo;{STORIES[2].quote}&rdquo;</blockquote>
            <figcaption className="mt-6 text-[13px] uppercase tracking-[0.14em] text-[#6f6a60]">{STORIES[2].f.name} · {STORIES[2].niche} · sample story</figcaption>
          </figure>
        </section>

        <section aria-labelledby="cta-h" className="border-t border-[#111]/15">
          <div className="mx-auto max-w-[1240px] px-4 py-20 md:px-10 md:py-28">
            <h2 id="cta-h" className={`${serif} max-w-[900px] text-[48px] leading-[1] md:text-[96px]`}>Start with the people you know.</h2>
            <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4">
              <Link href={LINKS.start} className="inline-flex h-12 items-center bg-[#111] px-7 text-[15px] font-medium text-[#f6f4ef] hover:bg-[#333]">Get started</Link>
              <Link href={LINKS.creator} className="border-b border-[#111] pb-0.5 text-[15px] hover:opacity-60">I&rsquo;m a creator</Link>
              <Link href={LINKS.brand} className="border-b border-[#111] pb-0.5 text-[15px] hover:opacity-60">I&rsquo;m a brand</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto max-w-[1240px] border-t border-[#111]/15 px-4 pb-24 pt-8 md:px-10">
        <Credits className="max-w-[760px] text-[#6f6a60]" />
      </footer>
    </div>
  );
}
