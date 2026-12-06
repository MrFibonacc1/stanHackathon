/* eslint-disable @next/next/no-img-element -- hotlinked Unsplash photo, sized by the URL */
import { Mic, Sparkles, Timer, Zap } from "lucide-react";
import type { ReactNode } from "react";
import { FACES, photoUrl } from "./people";
import { Container, Heading, Tag } from "./parts";
import { Reveal } from "./Reveal";
import { ViralReel } from "./ViralReel";

const MOMENTS = [
  { at: 0, w: 10, c: "var(--hot)", label: "Hook" },
  { at: 28, w: 8, c: "var(--sky)", label: "Reveal" },
  { at: 62, w: 10, c: "var(--mint)", label: "Taste test" },
];

export function ViralSection() {
  return (
    <section id="viral" aria-labelledby="viral-title" className="scroll-mt-24 pt-28 md:pt-36">
      <Container className="mb-10">
        <div className="flex flex-col items-start gap-5">
          <Tag className="bg-[var(--sun)]">Going viral</Tag>
          <Heading id="viral-title">See what&rsquo;s taking off in your niche.</Heading>
          <p className="max-w-[560px] text-[18px] leading-[28px] text-[var(--lp-body)]">
            We track trending short videos across niches, every few hours. Here&rsquo;s what&rsquo;s climbing right now.
          </p>
        </div>
      </Container>

      <ViralReel />

      <Container className="mt-16 md:mt-24">
        <div className="sc-soft grid gap-10 bg-[var(--sky-soft)] p-5 shadow-[6px_7px_0_var(--ink)] md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] md:items-center md:p-12">
          <Reveal>
            <div className="mx-auto w-full max-w-[300px] rotate-[-2deg]">
              <div className="sc-sticker overflow-hidden p-0">
                <div className="relative aspect-[9/13]">
                  <img src={photoUrl(FACES.shoot2, 600, 870)} alt={FACES.shoot2.alt} loading="lazy" className="absolute inset-0 size-full object-cover" />
                  <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                  <span className="absolute left-3 top-3 rounded-full border-2 border-[var(--ink)] bg-[var(--sun)] px-2.5 py-0.5 text-[12px] font-extrabold">Example breakdown</span>
                  <div className="absolute inset-x-3 bottom-3 text-white">
                    <div className="relative h-2.5 rounded-full bg-white/35" aria-hidden>
                      {MOMENTS.map((m) => (
                        <span key={m.label} className="absolute inset-y-0 rounded-full" style={{ left: `${m.at}%`, width: `${m.w}%`, background: m.c }} />
                      ))}
                      <span className="absolute -top-1 left-[34%] size-4.5 rounded-full border-2 border-[var(--ink)] bg-white" />
                    </div>
                    <p className="mt-2 flex justify-between text-[12px] font-bold"><span>0:00</span><span>0:30</span></p>
                  </div>
                </div>
              </div>
            </div>
          </Reveal>

          <div>
            <h3 className="text-[30px] font-extrabold leading-[34px] tracking-[-0.03em] md:text-[40px] md:leading-[44px]">Why it went viral, in plain words.</h3>
            <p className="mt-3 max-w-[520px] text-[17px] leading-[26px] text-[var(--lp-body)]">
              Pick any trending video. We break down what made people stay, then turn it into tips and a script for your next one.
            </p>
            <ul className="mt-7 grid gap-3 sm:grid-cols-2">
              <Point icon={<Timer size={17} strokeWidth={2.25} />} bg="var(--pink)" title="First 10 seconds">
                Opens on the finished dish, then &ldquo;you&rsquo;ve been making rice wrong.&rdquo;
              </Point>
              <Point icon={<Mic size={17} strokeWidth={2.25} />} bg="var(--sun)" title="Every voice">
                <span className="sc-wave mr-2 inline-flex h-3.5 items-center gap-[3px] align-middle" aria-hidden>
                  {[0, 1, 2, 3, 4].map((i) => <i key={i} style={{ height: 14, animationDelay: `${i * 120}ms` }} />)}
                </span>
                Host on camera, a friend laughing off screen.
              </Point>
              <Point icon={<Zap size={17} strokeWidth={2.25} />} bg="var(--mint)" title="Moments">
                0:09 the crunch reveal. 0:19 the taste test.
              </Point>
              <Point icon={<Sparkles size={17} strokeWidth={2.25} />} bg="var(--lilac)" title="Your script">
                Same hook, your kitchen, your collab partner on the second voice.
              </Point>
            </ul>
          </div>
        </div>
      </Container>
    </section>
  );
}

function Point({ icon, bg, title, children }: { icon: ReactNode; bg: string; title: string; children: ReactNode }) {
  return (
    <li className="sc-sticker p-4">
      <p className="flex items-center gap-2.5 text-[15px] font-extrabold">
        <span className="grid size-8 place-items-center rounded-full border-2 border-[var(--ink)]" style={{ background: bg }} aria-hidden>{icon}</span>
        {title}
      </p>
      <p className="mt-2 text-[14px] leading-[21px] text-[var(--lp-body)]">{children}</p>
    </li>
  );
}
