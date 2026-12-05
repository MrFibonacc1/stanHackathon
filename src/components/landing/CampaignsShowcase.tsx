"use client";

import { ArrowRight, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { api } from "@/lib/api-client";
import { FIELD_LABELS } from "@/lib/taxonomy";
import { Container, Heading } from "./parts";

type Card = { id: string; brand: string; title: string; niche: string; reward: string; bonus: string; people: number };

/** Shown until the live list loads, and if it fails. Ids match the seeded campaigns. */
const SAMPLES: Card[] = [
  { id: "seed-framekit-redesign-in-one-take", brand: "Framekit", title: "Redesign it in one take", niche: "Design", reward: "$250 per approved video", bonus: "+$80", people: 102 },
  { id: "seed-second-crack-neighbourhood-pour", brand: "Second Crack Coffee", title: "A neighbourhood, one pour at a time", niche: "Creators", reward: "$150 per approved video", bonus: "+$50", people: 91 },
  { id: "seed-pennyloop-money-conversation", brand: "Pennyloop", title: "The money conversation you keep putting off", niche: "Finance", reward: "$220 per approved video", bonus: "+$75", people: 62 },
  { id: "seed-tidewake-first-ten-minutes", brand: "Lanternfish Games", title: "First ten minutes of Tidewake, with someone who has never played", niche: "Software", reward: "$180 per approved video", bonus: "+$60", people: 71 },
  { id: "seed-margin-notes-teach-it-back", brand: "Margin Notes", title: "Teach it back in 45 seconds", niche: "Education", reward: "$120 per approved video", bonus: "+$40", people: 122 },
];

const GRADS = [
  ["#dbe8ff", "#f3f7ff", "#1d4fa8"],
  ["#ffe4d2", "#fff6ef", "#a24a14"],
  ["#e0f4ec", "#f4fbf8", "#11745f"],
  ["#ece6ff", "#f7f4ff", "#5536b8"],
  ["#ffe1ec", "#fff4f8", "#a42459"],
];
const GRADS_DARK = [
  ["#1d2b44", "#202634", "#9cc1ff"],
  ["#3a2a1f", "#2b2420", "#ffbd8a"],
  ["#1b3530", "#1f2a27", "#7fe3cd"],
  ["#2b2545", "#24222f", "#c6b5ff"],
  ["#3b2230", "#2c2127", "#ff9fc4"],
];

function initialsOf(brand: string) {
  return brand
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function CampaignCard({ c, i }: { c: Card; i: number }) {
  const [a, b, ink] = GRADS[i % GRADS.length];
  const [da, db, dink] = GRADS_DARK[i % GRADS_DARK.length];
  return (
    <Link
      href={`/campaigns/${encodeURIComponent(c.id)}`}
      className="group flex w-[264px] shrink-0 flex-col overflow-hidden rounded-[20px] border border-[var(--lp-hair)] bg-[var(--lp-window)] transition-transform duration-200 hover:-translate-y-1 md:w-[284px]"
      style={
        {
          "--g-a": a,
          "--g-b": b,
          "--g-ink": ink,
          "--gd-a": da,
          "--gd-b": db,
          "--gd-ink": dink,
        } as CSSProperties
      }
    >
      <div className="relative m-1.5 flex h-[250px] flex-col justify-between rounded-[15px] bg-[linear-gradient(160deg,var(--g-a),var(--g-b))] p-4 text-[var(--g-ink)] dark:bg-[linear-gradient(160deg,var(--gd-a),var(--gd-b))] dark:text-[var(--gd-ink)] md:h-[300px]">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate rounded-pill bg-white/70 px-2.5 py-1 text-[11.5px] font-medium dark:bg-black/25">{c.niche}</span>
          <span className="num shrink-0 whitespace-nowrap rounded-pill bg-[var(--lp-pill)] px-2.5 py-1 text-[11px] text-[var(--lp-pill-ink)]">
            {c.bonus} intro bonus
          </span>
        </div>
        <span className="lp-head text-[64px] font-semibold leading-none tracking-[-0.06em] opacity-90">{initialsOf(c.brand)}</span>
        <p className="lp-head line-clamp-2 text-[18px] font-semibold leading-[22px] tracking-[-0.03em]">{c.title}</p>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 px-4 pb-4 pt-2.5">
        <p className="text-[13px] font-medium">{c.brand}</p>
        <p className="num text-[12.5px] text-[var(--lp-body)]">{c.reward}</p>
        <p className="mt-1 flex items-center gap-1.5 text-[12.5px] text-[var(--lp-muted)]">
          <Users size={13} strokeWidth={1.75} aria-hidden />
          {c.people} people one friend away
        </p>
      </div>
    </Link>
  );
}

export function CampaignsShowcase() {
  const [cards, setCards] = useState<Card[]>(SAMPLES);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const people = await api.uploaders();
        const viewer = people[0]?.id;
        if (!viewer) return;
        const list = await api.campaigns(viewer);
        if (!alive || list.length === 0) return;
        setCards(
          list.map(({ campaign: c, matchCount }) => ({
            id: c.id,
            brand: c.brand,
            title: c.title,
            niche: FIELD_LABELS[c.niche] ?? c.niche,
            reward: c.reward,
            bonus: c.introBonus.match(/\+\$\d+/)?.[0] ?? "+bonus",
            people: matchCount,
          })),
        );
      } catch {
        // keep the sample cards
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  return (
    <Container id="campaigns" label="campaigns-title" className="mt-36 md:mt-44">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Heading id="campaigns-title" muted="Pick one.">
          Every collab here started with a friend.
        </Heading>
        <Link href="/campaigns" className="inline-flex items-center gap-1.5 text-[14px] text-[var(--lp-body)] hover:text-[var(--lp-text)]">
          All campaigns <ArrowRight size={15} strokeWidth={1.75} aria-hidden />
        </Link>
      </div>
      <p className="mt-4 max-w-[600px] text-[16px] leading-[26px] text-[var(--lp-body)]">
        Brands post paid content campaigns. Weft matches you with a collaborator one friend away, names the friend who links
        you, drafts the intro and a two-person script, and the collab earns an intro bonus.
      </p>
      <div className="no-scrollbar -mx-4 mt-10 flex gap-4 overflow-x-auto px-4 pb-4 md:-mx-10 md:px-10">
        {cards.map((c, i) => (
          <CampaignCard key={c.id} c={c} i={i} />
        ))}
      </div>
    </Container>
  );
}
