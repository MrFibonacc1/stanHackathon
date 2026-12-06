import Link from "next/link";
import { ArrowRight, Eye, Users } from "lucide-react";
import { CAMPAIGN } from "./content";
import { Avatar, Chip, Container, Eyebrow } from "./parts";
import { FACES } from "./people";
import { Reveal } from "./Reveal";

const PAIRS = [
  { a: FACES.maya, b: FACES.omar, via: "Mateo" },
  { a: FACES.ana, b: FACES.sam, via: "Mateo" },
  { a: FACES.lena, b: FACES.zoe, via: "Kofi" },
];

export function ForBrands() {
  return (
    <Container id="brands" label="brands-title" className="mt-28 md:mt-40">
      <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-10 rounded-[28px] border border-[var(--lp-hair)] bg-[var(--lp-card)] p-5 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:gap-12 md:p-12">
        <Reveal>
          <Eyebrow>For brands</Eyebrow>
          <h2 id="brands-title" className="mt-1 text-[30px] font-semibold leading-[36px] tracking-[-0.04em] md:text-[40px] md:leading-[46px]">
            Post a campaign. <span className="text-[var(--lp-muted)]">We bring creators who already know each other.</span>
          </h2>
          <p className="mt-4 max-w-[420px] text-[15px] leading-[24px] text-[var(--lp-body)]">
            Set a fixed budget and a reward per 1K views. Creator pairs join through a friend they share, so they show up and film
            together.
          </p>
          <Link href="/signup?role=advertiser" className="lp-pill mt-7 h-12 px-6 text-[16px]">
            Post a campaign <ArrowRight size={16} aria-hidden />
          </Link>
        </Reveal>

        <Reveal delay={120}>
          <div className="rounded-[18px] border border-[var(--lp-hair)] bg-[var(--lp-window)] p-4 shadow-[var(--lp-shadow)] md:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[12px] font-medium text-[var(--lp-muted)]">Your campaign</p>
                <p className="mt-0.5 text-[17px] font-semibold leading-[22px] tracking-[-0.02em]">
                  {CAMPAIGN.brand} · {CAMPAIGN.title}
                </p>
              </div>
              <Chip tone="good">
                <span className="size-1.5 rounded-full bg-current" /> Live
              </Chip>
            </div>

            {/* budget */}
            <div className="mt-5">
              <div className="flex items-baseline justify-between text-[12.5px]">
                <span className="font-medium">Budget $5,000</span>
                <span className="text-[var(--lp-muted)]">{CAMPAIGN.rate}</span>
              </div>
              <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-[var(--lp-card)]" role="img" aria-label="$3,240 allocated, $1,760 remaining">
                <span className="h-full bg-[var(--lp-text)]" style={{ width: "64.8%" }} />
              </div>
              <div className="mt-2 flex justify-between text-[12px]">
                <span>
                  <span className="tabular-nums font-semibold">$3,240</span> <span className="text-[var(--lp-muted)]">allocated, est.</span>
                </span>
                <span>
                  <span className="tabular-nums font-semibold">$1,760</span> <span className="text-[var(--lp-muted)]">remaining</span>
                </span>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2">
              <div className="rounded-[12px] bg-[var(--lp-card)] p-3">
                <p className="flex items-center gap-1.5 text-[12px] text-[var(--lp-muted)]">
                  <Users size={13} aria-hidden /> Creator pairs joined
                </p>
                <p className="tabular-nums mt-1 text-[22px] font-semibold tracking-[-0.03em]">14</p>
              </div>
              <div className="rounded-[12px] bg-[var(--lp-card)] p-3">
                <p className="flex items-center gap-1.5 text-[12px] text-[var(--lp-muted)]">
                  <Eye size={13} aria-hidden /> Views so far
                </p>
                <p className="tabular-nums mt-1 text-[22px] font-semibold tracking-[-0.03em]">1.08M</p>
              </div>
            </div>

            <ul className="mt-4 flex flex-col divide-y divide-[var(--lp-hair)]">
              {PAIRS.map((p) => (
                <li key={p.a.name} className="flex items-center gap-3 py-2.5 text-[13px]">
                  <span className="flex shrink-0 -space-x-2">
                    <Avatar face={p.a} size={28} ring />
                    <Avatar face={p.b} size={28} ring />
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-semibold">
                      {p.a.name} &amp; {p.b.name}
                    </span>{" "}
                    <span className="text-[var(--lp-muted)]">met via {p.via}</span>
                  </span>
                  <span className="text-[12px] text-[var(--lp-muted)] max-sm:hidden">filming</span>
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
      </div>
    </Container>
  );
}
