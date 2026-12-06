import Link from "next/link";
import { ArrowRight, Building2, Search, Target, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import { Cover } from "@/components/campaigns/Cover";
import type { CampaignLook } from "@/components/campaigns/discoverData";
import { FACES, type Face } from "./people";
import { Container, FaceStack, Heading, Tag } from "./parts";
import { Reveal } from "./Reveal";

const CAMPAIGNS: (CampaignLook & { title: string; est: string; meta: string; team: Face[] })[] = [
  { id: "lp-oat", brand: "Oat & Ember", category: "food", niche: "creator_media", title: "Crispy rice week", est: "~$380", meta: "Teams of 2 · 6 days left", team: [FACES.maya, FACES.omar] },
  { id: "lp-glow", brand: "Glowlab", category: "beauty", niche: "creator_media", title: "Morning routine, honestly", est: "~$520", meta: "Teams of 2 · 9 days left", team: [FACES.zoe, FACES.kofi] },
  { id: "lp-loop", brand: "Loop Run Club", category: "fitness", niche: "health", title: "First 5K with a friend", est: "~$290", meta: "Teams of 2 · 12 days left", team: [FACES.jordan, FACES.lena] },
];

export function BrandCampaigns() {
  return (
    <Container id="campaigns" label="brands-title" className="pt-28 md:pt-36">
      <div className="flex flex-col items-start gap-5">
        <Tag className="bg-[var(--peach)]">For brands</Tag>
        <Heading id="brands-title">Fund campaigns creators actually want to film.</Heading>
        <p className="max-w-[580px] text-[18px] leading-[28px] text-[var(--lp-body)]">
          Post a campaign with a fixed budget. We pair creators who know each other through a friend, so the videos feel real.
        </p>
      </div>

      <ul className="mt-12 grid gap-6 md:grid-cols-3">
        {CAMPAIGNS.map((c, i) => (
          <li key={c.id}>
            <Reveal delay={i * 110}>
              <article className="sc-sticker overflow-hidden p-0 transition-transform duration-300 hover:-rotate-1" aria-label={`${c.brand}: ${c.title}`}>
                <Cover campaign={c} className="h-[150px] border-b-2 border-[var(--ink)]" />
                <div className="p-5">
                  <h3 className="text-[20px] font-extrabold leading-[24px] tracking-[-0.02em]">{c.title}</h3>
                  <p className="mt-1 text-[14px] text-[var(--lp-body)]">{c.meta}</p>
                  <div className="mt-5 flex items-end justify-between gap-3">
                    <div>
                      <p className="lp-head text-[30px] font-extrabold leading-none tracking-[-0.03em]">{c.est}</p>
                      <p className="mt-1 text-[12px] font-semibold text-[var(--lp-muted)]">estimated per creator</p>
                    </div>
                    <div className="text-right">
                      <FaceStack faces={c.team} size={38} className="justify-end" />
                      <p className="mt-1 text-[12px] font-semibold text-[var(--lp-body)]">{c.team.map((f) => f.name).join(" + ")}</p>
                    </div>
                  </div>
                </div>
              </article>
            </Reveal>
          </li>
        ))}
      </ul>

      <div className="mt-10 grid gap-4 md:grid-cols-3">
        <Perk icon={<Search size={18} strokeWidth={2.25} />} bg="var(--sky)" title="We research your niche">Tell us what you sell. We look at what&rsquo;s trending around it.</Perk>
        <Perk icon={<Target size={18} strokeWidth={2.25} />} bg="var(--pink)" title="See what could go viral">Which of your product&rsquo;s features people would stop scrolling for.</Perk>
        <Perk icon={<Wallet size={18} strokeWidth={2.25} />} bg="var(--mint)" title="A fixed budget">Set it once. No card needed to start.</Perk>
      </div>

      <div className="mt-10 flex flex-col gap-3 sm:flex-row">
        <Link href="/signup?role=advertiser" className="sc-btn sc-btn-ink h-14 px-7 text-[17px]">
          <Building2 size={18} strokeWidth={2.25} aria-hidden />
          I&rsquo;m a brand
          <ArrowRight size={18} strokeWidth={2.25} aria-hidden />
        </Link>
        <Link href="/signup?role=creator" className="sc-btn sc-btn-light h-14 px-7 text-[17px]">I&rsquo;m a creator</Link>
      </div>
    </Container>
  );
}

function Perk({ icon, bg, title, children }: { icon: ReactNode; bg: string; title: string; children: ReactNode }) {
  return (
    <div className="flex gap-3.5 rounded-[22px] border-2 border-dashed border-[var(--ink)]/40 p-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-full border-2 border-[var(--ink)]" style={{ background: bg }} aria-hidden>{icon}</span>
      <div>
        <p className="text-[16px] font-extrabold">{title}</p>
        <p className="mt-0.5 text-[14px] leading-[21px] text-[var(--lp-body)]">{children}</p>
      </div>
    </div>
  );
}
