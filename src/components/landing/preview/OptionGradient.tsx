/* Option 2, "Soft gradient": light page, soft colour glow, a big app screenshot, frosted glass cards. */
import Link from "next/link";
import { ArrowRight, Compass, Flame, Home, Megaphone, Sparkles, Upload, Users, Video } from "lucide-react";
import type { ReactNode } from "react";
import { Cover } from "@/components/campaigns/Cover";
import { Wordmark } from "@/components/shell/Wordmark";
import { FACES, type Face } from "../people";
import { CAMPAIGNS, LINKS, STEPS } from "./content";
import { Credits, Photo } from "./kit";
import { VideoRail } from "./VideoRail";

const INK = "#15132a";
const glass = "rounded-[24px] border border-white/80 bg-white/55 shadow-[0_20px_60px_-24px_rgba(70,50,140,0.25)] backdrop-blur-xl";
const btn = "inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-medium transition-[opacity,background-color]";

export function OptionGradient() {
  return (
    <div data-theme="light" className="pv-root relative min-h-dvh bg-[#f8f7fc] font-sans" style={{ color: INK }}>
      <Mesh />
      <header className="sticky top-0 z-40">
        <nav aria-label="Main" className="mx-auto mt-3 flex h-14 max-w-[1120px] items-center gap-6 rounded-full border border-white/70 bg-white/60 px-3 pl-5 backdrop-blur-xl max-md:mx-3">
          <Wordmark href="/" />
          <ul className="hidden items-center gap-6 text-[14px] text-[#5b5870] lg:flex">
            <li><a href="#how" className="hover:text-[#15132a]">How it works</a></li>
            <li><a href="#trending" className="hover:text-[#15132a]">Trending</a></li>
            <li><a href="#brands" className="hover:text-[#15132a]">For brands</a></li>
          </ul>
          <div className="ml-auto flex items-center gap-2">
            <Link href={LINKS.login} className="hidden px-3 text-[14px] text-[#5b5870] hover:text-[#15132a] sm:block">Sign in</Link>
            <Link href={LINKS.start} className="inline-flex h-9 items-center rounded-full bg-[#15132a] px-4 text-[14px] font-medium text-white hover:opacity-90">Get started</Link>
          </div>
        </nav>
      </header>

      <main className="relative">
        <section aria-labelledby="h1" className="mx-auto max-w-[1200px] px-4 pb-20 pt-16 md:px-10 md:pt-24">
          <div className="mx-auto max-w-[780px] text-center">
            <h1 id="h1" className="text-[42px] font-semibold leading-[1.04] tracking-[-0.045em] [text-wrap:balance] md:text-[72px]">
              Your friends know people. Let&rsquo;s make something together.
            </h1>
            <p className="mx-auto mt-5 max-w-[560px] text-[17px] leading-[27px] text-[#5b5870] md:text-[19px] md:leading-[30px]">
              Stan maps the people you know, matches you with creators one intro away, and shows you what&rsquo;s trending in your niche.
            </p>
            <div className="mt-9 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
              <Link href={LINKS.start} className={`${btn} bg-[#15132a] text-white hover:opacity-90`}>Get started <ArrowRight size={16} aria-hidden /></Link>
              <Link href={LINKS.demo} className={`${btn} border border-white/80 bg-white/60 backdrop-blur-md hover:bg-white/80`}>Try the demo</Link>
            </div>
          </div>
          <AppWindow />
        </section>

        <section id="how" aria-labelledby="how-h" className="mx-auto max-w-[1200px] scroll-mt-24 px-4 py-20 md:px-10">
          <Head id="how-h" title="How it works" lead="Three steps. About five minutes." center />
          <ol className="mt-12 grid gap-4 md:grid-cols-3">
            {STEPS.map((s, i) => {
              const Icon = [Upload, Users, Video][i];
              return (
                <li key={s.title} className={`${glass} p-7`}>
                  <span className="grid size-11 place-items-center rounded-2xl text-white" style={{ background: ["linear-gradient(135deg,#ff8ab8,#b48cff)", "linear-gradient(135deg,#7aa8ff,#8be0ff)", "linear-gradient(135deg,#ffb38a,#ff8ab8)"][i] }}>
                    <Icon size={20} aria-hidden />
                  </span>
                  <h3 className="mt-5 text-[19px] font-semibold tracking-[-0.02em]">{s.title}</h3>
                  <p className="mt-1.5 text-[15px] leading-[23px] text-[#5b5870]">{s.body}</p>
                </li>
              );
            })}
          </ol>
        </section>

        <section id="trending" aria-labelledby="tr-h" className="scroll-mt-24 py-20">
          <div className="mx-auto max-w-[1200px] px-4 md:px-10">
            <Head id="tr-h" title="What's going viral right now" lead="Real trending short videos. Pick one and we'll tell you why it worked: the hook, the voices, the moments." />
          </div>
          <div className="mt-10"><VideoRail variant="glass" /></div>
        </section>

        <section id="brands" aria-labelledby="br-h" className="mx-auto max-w-[1200px] scroll-mt-24 px-4 py-20 md:px-10">
          <Head id="br-h" title="For brands: campaigns creators want to film" lead="Set a fixed budget. We team up creators who know each other through a friend, so the videos feel real." />
          <ul className="mt-12 grid gap-5 md:grid-cols-3">
            {CAMPAIGNS.map((c) => (
              <li key={c.id} className={`${glass} overflow-hidden p-0`}>
                <Cover campaign={c} className="h-[150px]" />
                <div className="flex items-end justify-between gap-3 p-5">
                  <div>
                    <h3 className="text-[16px] font-semibold">{c.title}</h3>
                    <p className="text-[13px] text-[#5b5870]">{c.meta}</p>
                    <p className="mt-3 text-[26px] font-semibold tracking-[-0.03em]">{c.est}</p>
                    <p className="text-[12px] text-[#5b5870]">estimated per creator</p>
                  </div>
                  <Faces faces={c.team} />
                </div>
              </li>
            ))}
          </ul>
          <Link href={LINKS.brand} className={`${btn} mt-8 bg-[#15132a] text-white hover:opacity-90`}>I&rsquo;m a brand <ArrowRight size={16} aria-hidden /></Link>
        </section>

        <section aria-labelledby="cta-h" className="mx-auto max-w-[1200px] px-4 pb-24 md:px-10">
          <div className="relative overflow-hidden rounded-[32px] px-6 py-16 text-center text-white md:py-24" style={{ background: "linear-gradient(120deg,#8b6cff 0%,#ff7eb3 55%,#ffb27a 100%)" }}>
            <h2 id="cta-h" className="mx-auto max-w-[640px] text-[32px] font-semibold leading-[1.1] tracking-[-0.04em] md:text-[52px]">Start with the people you know.</h2>
            <p className="mt-4 text-[16px] text-white/85">Free for creators. Brands start without a card.</p>
            <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
              <Link href={LINKS.start} className={`${btn} bg-white text-[#15132a] hover:opacity-90`}>Get started <ArrowRight size={16} aria-hidden /></Link>
              <Link href={LINKS.demo} className={`${btn} border border-white/50 bg-white/10 hover:bg-white/20`}>Try the demo</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="relative mx-auto max-w-[1200px] px-4 pb-24 md:px-10">
        <div className="border-t border-[#15132a]/10 pt-8">
          <Wordmark href="/" />
          <Credits className="mt-5 max-w-[760px] text-[#5b5870]" />
        </div>
      </footer>
    </div>
  );
}

function Mesh() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[1100px] overflow-hidden">
      <div className="pv-drift absolute -left-[10%] top-[-10%] h-[520px] w-[620px] rounded-full bg-[#ffb3d1] opacity-60 blur-[100px]" />
      <div className="pv-drift-2 absolute right-[-8%] top-[0%] h-[560px] w-[640px] rounded-full bg-[#b9a7ff] opacity-60 blur-[110px]" />
      <div className="pv-drift absolute left-[30%] top-[35%] h-[480px] w-[560px] rounded-full bg-[#9fd8ff] opacity-50 blur-[110px]" />
      <div className="pv-drift-2 absolute right-[20%] top-[55%] h-[360px] w-[420px] rounded-full bg-[#ffd2b0] opacity-60 blur-[100px]" />
    </div>
  );
}

function Head({ id, title, lead, center }: { id: string; title: string; lead?: string; center?: boolean }) {
  return (
    <div className={center ? "mx-auto max-w-[620px] text-center" : "max-w-[620px]"}>
      <h2 id={id} className="text-[30px] font-semibold leading-[1.12] tracking-[-0.035em] [text-wrap:balance] md:text-[44px]">{title}</h2>
      {lead && <p className="mt-4 text-[16px] leading-[26px] text-[#5b5870]">{lead}</p>}
    </div>
  );
}

function Faces({ faces }: { faces: Face[] }) {
  return (
    <span className="flex shrink-0">
      {faces.map((f, i) => <Photo key={f.photo} face={f} w={80} decorative className={`size-9 rounded-full ring-2 ring-white ${i ? "-ml-2" : ""}`} />)}
    </span>
  );
}

const MATCHES: { f: Face; via: string; fit: number; niche: string }[] = [
  { f: FACES.omar, via: "Mateo", fit: 94, niche: "Food" },
  { f: FACES.zoe, via: "Ana", fit: 88, niche: "Beauty" },
  { f: FACES.kofi, via: "Jordan", fit: 81, niche: "Music" },
];

/** A big, glassy screenshot of the app's home. */
function AppWindow() {
  return (
    <div className="relative mx-auto mt-14 max-w-[1060px] md:mt-20">
      <div className="rounded-[28px] border border-white/80 bg-white/40 p-2 shadow-[0_40px_120px_-40px_rgba(70,50,140,0.45)] backdrop-blur-2xl md:p-3">
        <div className="overflow-hidden rounded-[22px] border border-black/[0.05] bg-white">
          <div className="flex items-center gap-2 border-b border-black/[0.05] px-4 py-3">
            <span className="size-2.5 rounded-full bg-[#ff5f57]" /><span className="size-2.5 rounded-full bg-[#febc2e]" /><span className="size-2.5 rounded-full bg-[#28c840]" />
            <span className="ml-3 truncate rounded-md bg-[#f4f3f8] px-3 py-1 text-[12px] text-[#5b5870]">Home · Stan Campaigns</span>
          </div>
          <div className="grid md:grid-cols-[200px_1fr]">
            <aside className="hidden border-r border-black/[0.05] p-3 md:block">
              {[{ I: Home, l: "Home", on: true }, { I: Users, l: "Matches" }, { I: Flame, l: "Trending" }, { I: Megaphone, l: "Campaigns" }, { I: Sparkles, l: "Ask Stan" }, { I: Compass, l: "Explore" }].map(({ I, l, on }) => (
                <p key={l} className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] ${on ? "bg-[#f1eefe] font-medium text-[#5b3df5]" : "text-[#5b5870]"}`}><I size={15} aria-hidden />{l}</p>
              ))}
            </aside>
            <div className="p-4 md:p-6">
              <p className="text-[13px] text-[#5b5870]">Good morning, Maya</p>
              <p className="mt-0.5 text-[20px] font-semibold tracking-[-0.02em] md:text-[24px]">3 creators are one friend away</p>
              <div className="mt-5 grid gap-4 lg:grid-cols-[1.2fr_1fr]">
                <ul className="divide-y divide-black/[0.05] rounded-2xl border border-black/[0.06]">
                  {MATCHES.map((m) => (
                    <li key={m.f.photo} className="flex items-center gap-3 px-3.5 py-3">
                      <Photo face={m.f} w={88} decorative className="size-10 rounded-full" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-medium">{m.f.name} <span className="font-normal text-[#5b5870]">· {m.niche}</span></span>
                        <span className="block text-[12px] text-[#5b5870]">via {m.via}</span>
                      </span>
                      <span className="rounded-full bg-[#f1eefe] px-2 py-0.5 text-[12px] font-medium text-[#5b3df5]">{m.fit}% fit</span>
                    </li>
                  ))}
                </ul>
                <div className="grid grid-cols-2 gap-3">
                  {[FACES.shoot, FACES.lena].map((f, i) => (
                    <figure key={f.photo} className="relative aspect-[3/4] overflow-hidden rounded-2xl">
                      <Photo face={f} w={300} h={400} className="absolute inset-0 size-full" decorative eager />
                      <span className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                      <figcaption className="absolute bottom-2.5 left-3 text-white">
                        <span className="block text-[11px] opacity-80">{["Food", "Beauty"][i]}</span>
                        <span className="text-[15px] font-semibold">{["1.3M", "2.1M"][i]} views</span>
                      </figcaption>
                    </figure>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <Float className="-left-6 top-[38%] hidden lg:block">
        <p className="flex items-center gap-1.5 text-[12px] text-[#5b5870]"><Sparkles size={13} className="text-[#7c5cff]" aria-hidden /> Ask Stan</p>
        <p className="mt-1 text-[14px]">Mateo can introduce you to Omar.</p>
      </Float>
      <Float className="-right-6 bottom-[14%] hidden lg:block">
        <p className="text-[12px] text-[#5b5870]">Crispy rice week</p>
        <p className="text-[20px] font-semibold tracking-[-0.02em]">~$380 <span className="text-[12px] font-normal text-[#5b5870]">est. each</span></p>
      </Float>
    </div>
  );
}

function Float({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={`absolute w-[230px] ${glass} rounded-2xl p-4 ${className ?? ""}`}>{children}</div>;
}
