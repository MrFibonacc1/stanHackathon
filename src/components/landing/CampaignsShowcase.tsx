"use client";

import { ArrowRight, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { Cover } from "@/components/campaigns/Cover";
import { groupLabel, groupOf, money, type CampaignLook } from "@/components/campaigns/discoverData";
import { Container, Heading } from "./parts";

type Card = CampaignLook & { title: string; label: string; reward: string; budget?: number; bonus: string; people: number };

/** Shown until the live list loads, and if it fails. Ids match the seeded campaigns. */
const SAMPLES: Card[] = [
  { id: "seed-tidewake-first-ten-minutes", brand: "Lanternfish Games", title: "First ten minutes of Tidewake, with someone who has never played", niche: "creator_media", category: "gaming", label: "Gaming", reward: "$3.00 per 1,000 views", budget: 15000, bonus: "+$60", people: 91 },
  { id: "seed-hollow-oak-chili-crisp", brand: "Hollow Oak Pantry", title: "One jar, three dinners", niche: "creator_media", category: "food", label: "Food & Cooking", reward: "$2.00 per 1,000 views", budget: 18000, bonus: "+$60", people: 91 },
  { id: "seed-dewfall-morning-routine", brand: "Dewfall Botanics", title: "A morning routine for someone who hates routines", niche: "creator_media", category: "beauty", label: "Beauty", reward: "$3.00 per 1,000 views", budget: 32000, bonus: "+$90", people: 91 },
  { id: "seed-ironbloom-kettlebell", brand: "Ironbloom", title: "Ten minutes, one kettlebell, two people", niche: "health", category: "fitness", label: "Fitness", reward: "$2.50 per 1,000 views", budget: 26000, bonus: "+$80", people: 49 },
  { id: "seed-framekit-redesign-in-one-take", brand: "Framekit", title: "Redesign it in one take", niche: "software", category: "tech", label: "Tech", reward: "$3.50 per 1,000 views", budget: 18000, bonus: "+$80", people: 71 },
  { id: "seed-pennyloop-money-conversation", brand: "Pennyloop", title: "The money conversation you keep putting off", niche: "finance", category: "finance", label: "Finance", reward: "$4.00 per 1,000 views", budget: 22000, bonus: "+$75", people: 62 },
];

function CampaignCard({ c }: { c: Card }) {
  return (
    <Link
      href={`/campaigns/${encodeURIComponent(c.id)}`}
      className="group flex w-[264px] shrink-0 flex-col overflow-hidden rounded-[20px] border border-[var(--lp-hair)] bg-[var(--lp-window)] transition-transform duration-200 hover:-translate-y-1 md:w-[284px]"
    >
      <Cover campaign={c} className="m-1.5 h-[250px] rounded-[15px] md:h-[300px]">
        <span className="num absolute right-4 top-4 whitespace-nowrap rounded-pill bg-white/90 px-2.5 py-1 text-[11px] text-[#141414]">
          {c.bonus} intro bonus
        </span>
      </Cover>
      <div className="flex flex-1 flex-col gap-1.5 px-4 pb-4 pt-2.5">
        <p className="lp-head line-clamp-2 text-[16px] font-semibold leading-[21px] tracking-[-0.02em]">{c.title}</p>
        <p className="text-[13px] font-medium text-[var(--lp-body)]">{c.brand} · {c.label}</p>
        <p className="num text-[12.5px] text-[var(--lp-body)]">
          {c.reward}{typeof c.budget === "number" ? ` · ${money(c.budget)} budget` : ""}
        </p>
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
            niche: c.niche,
            category: c.category,
            label: groupLabel(groupOf(c)),
            reward: c.reward,
            budget: c.budget,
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
        Brands post paid content campaigns. Stan Campaigns matches you with a collaborator one friend away, names the friend who links
        you, drafts the intro and a two-person script, and the collab earns an intro bonus.
      </p>
      <div className="no-scrollbar -mx-4 mt-10 flex gap-4 overflow-x-auto px-4 pb-4 md:-mx-10 md:px-10">
        {cards.map((c) => (
          <CampaignCard key={c.id} c={c} />
        ))}
      </div>
    </Container>
  );
}
