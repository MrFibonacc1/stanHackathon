/* eslint-disable @next/next/no-img-element -- hotlinked Unsplash photos, sized by the URL */
import Link from "next/link";
import { ArrowRight, Check, Sparkles } from "lucide-react";
import { FACES, photoUrl, type Face } from "./people";
import { Container, Heading, Tag } from "./parts";
import { Reveal } from "./Reveal";

const POINTS = [
  "The warmest path to anyone, through people you already know",
  "A collaborator who shares a mutual friend with you",
  "An intro bonus when a mutual brings you together",
];

const PATH: { f: Face; role: string; bg: string; tilt: string }[] = [
  { f: FACES.maya, role: "You", bg: "var(--sun)", tilt: "-3deg" },
  { f: FACES.mateo, role: "Friend", bg: "var(--sky)", tilt: "2deg" },
  { f: FACES.omar, role: "Creator", bg: "var(--mint)", tilt: "-2deg" },
];

export function FriendAway() {
  return (
    <Container id="match" label="match-title" className="pt-28 md:pt-36">
      <div className="sc-soft relative overflow-hidden bg-[var(--pink)] px-5 py-10 shadow-[6px_7px_0_var(--ink)] md:px-14 md:py-16">
        <div className="relative grid gap-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-center">
          <div>
            <Tag>Matched one friend away</Tag>
            <Heading id="match-title" className="mt-5">Your next collab is a friend of a friend.</Heading>
            <p className="mt-5 max-w-[480px] text-[18px] leading-[28px] text-[var(--ink)]/80">
              Cold DMs get ignored. Friends of friends say yes. We find creators who share a mutual with you, and the mutual makes the intro.
            </p>
            <ul className="mt-7 space-y-3">
              {POINTS.map((p) => (
                <li key={p} className="flex gap-3 text-[16px] font-semibold leading-[24px]">
                  <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border-2 border-[var(--ink)] bg-white">
                    <Check size={13} strokeWidth={3} aria-hidden />
                  </span>
                  {p}
                </li>
              ))}
            </ul>
            <Link href="/signup?role=creator" className="sc-btn sc-btn-ink mt-9 h-13 px-6 py-3 text-[16px]">
              Find my match
              <ArrowRight size={18} strokeWidth={2.25} aria-hidden />
            </Link>
          </div>

          <div>
            <Reveal>
              <ol className="relative grid grid-cols-3 gap-2 sm:gap-4" aria-label="An intro path: you, your friend Mateo, then Omar">
                <svg aria-hidden viewBox="0 0 300 20" preserveAspectRatio="none" className="absolute inset-x-[16%] top-[36%] h-5 w-[68%]">
                  <path d="M0 10 H300" stroke="var(--ink)" strokeWidth="3" fill="none" className="sc-dash" vectorEffect="non-scaling-stroke" />
                </svg>
                {PATH.map((p) => (
                  <li key={p.role} className="relative" style={{ rotate: p.tilt }}>
                    <div className="sc-sticker overflow-hidden p-0">
                      <img src={photoUrl(p.f, 360, 400)} alt={p.f.alt} loading="lazy" className="aspect-[9/10] w-full object-cover" />
                      <div className="border-t-2 border-[var(--ink)] px-2 py-2 sm:px-3 sm:py-2.5" style={{ background: p.bg }}>
                        <p className="lp-head text-[16px] font-extrabold leading-tight sm:text-[20px]">{p.f.name}</p>
                        <p className="text-[11px] font-bold uppercase tracking-[0.04em] sm:text-[12px]">{p.role}</p>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </Reveal>

            <Reveal delay={150} className="mt-8">
              <div className="sc-sticker p-4 sm:p-5">
                <p className="flex items-center gap-2 text-[12px] font-extrabold uppercase tracking-[0.08em]">
                  <span className="grid size-7 place-items-center rounded-full border-2 border-[var(--ink)] bg-[var(--lilac)]">
                    <Sparkles size={13} strokeWidth={2.5} aria-hidden />
                  </span>
                  Ask Stan
                </p>
                <p className="ml-auto mt-3 w-fit max-w-[85%] rounded-[18px] rounded-br-md bg-[var(--ink)] px-4 py-2.5 text-[15px] leading-[22px] text-white">
                  Who can introduce me to a food creator?
                </p>
                <p className="mt-3 max-w-[92%] rounded-[18px] rounded-bl-md border-2 border-[var(--ink)] bg-[var(--lilac-soft)] px-4 py-2.5 text-[15px] leading-[22px]">
                  <strong>Mateo</strong> knows <strong>Omar</strong> from college. Omar films 30-second recipes and you both post food. Want me to draft the intro?
                </p>
              </div>
            </Reveal>
          </div>
        </div>
      </div>
    </Container>
  );
}
