"use client";

import { ArrowRight, Bell, Compass, Flame, Home, Megaphone, Search, Sparkles, Users } from "lucide-react";
import { Cover } from "@/components/campaigns/Cover";
import { WeftMark } from "@/components/shell/Wordmark";
import { cn } from "@/components/ui/cn";
import { CAMPAIGN, ME, MUTUAL, PARTNER } from "./content";
import { AskPanel, AskThread, Avatar, Chip } from "./parts";
import { photoUrl } from "./people";
import { ClipTile, LiveDot, useTrending } from "./Trending";

const NAV = [
  { label: "Home", Icon: Home },
  { label: "Campaigns", Icon: Megaphone, active: true },
  { label: "Trending", Icon: Flame },
  { label: "Matches", Icon: Users },
  { label: "Ask Stan", Icon: Sparkles },
];

/** A crisp HTML "screenshot" of the creator app on a campaign page, with Ask Stan open on the right. */
export function CampaignMock() {
  const { clips, live } = useTrending();
  return (
    <div className="overflow-hidden rounded-[16px] border border-black/[0.08] bg-white text-left shadow-[var(--lp-shadow-lg)] md:rounded-[20px]">
      {/* top bar */}
      <div className="flex h-11 items-center gap-3 border-b border-[var(--lp-hair)] px-3 md:h-12 md:px-4">
        <span className="flex items-center gap-2">
          <WeftMark size={20} />
          <span className="text-[13px] font-semibold tracking-[-0.02em]">
            Stan <span className="font-normal text-[var(--lp-muted)]">Campaigns</span>
          </span>
        </span>
        <span className="mx-auto hidden h-8 w-[300px] items-center gap-2 rounded-full border border-[var(--lp-hair)] bg-[var(--lp-bg)] px-3 text-[12px] text-[var(--lp-muted)] md:flex">
          <Search size={13} aria-hidden /> Search campaigns
        </span>
        <span className="ml-auto flex items-center gap-2.5 md:ml-0">
          <Bell size={15} className="text-[var(--lp-muted)]" aria-hidden />
          <Avatar face={ME.face} size={24} />
        </span>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-[168px_minmax(0,1fr)_300px]">
        {/* left rail */}
        <nav aria-hidden className="hidden flex-col gap-0.5 border-r border-[var(--lp-hair)] p-2.5 md:flex">
          {NAV.map(({ label, Icon, active }) => (
            <span
              key={label}
              className={cn(
                "flex items-center gap-2 rounded-[8px] px-2.5 py-2 text-[12.5px]",
                active ? "bg-[var(--lp-card)] font-semibold" : "text-[var(--lp-body)]",
              )}
            >
              <Icon size={14} aria-hidden />
              {label}
            </span>
          ))}
          <span className="mt-auto flex items-center gap-2 rounded-[10px] bg-[var(--lp-card)] p-2 text-[11px] leading-[15px] text-[var(--lp-body)]">
            <Compass size={13} className="shrink-0" aria-hidden />
            3 new campaigns in Food
          </span>
        </nav>

        {/* campaign page */}
        <div className="min-w-0 p-3 md:p-5">
          <Cover
            campaign={{ id: CAMPAIGN.id, brand: CAMPAIGN.brand, niche: CAMPAIGN.niche, category: CAMPAIGN.category, coverUrl: photoUrl(CAMPAIGN.cover, 1200, 420) }}
            variant="hero"
            className="h-[120px] rounded-[12px] md:h-[150px]"
          >
            <div className="absolute inset-0 flex flex-col justify-end p-3.5 md:p-4">
              <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-white/85">{CAMPAIGN.categoryLabel}</span>
              <span className="text-[22px] font-bold leading-[26px] tracking-[-0.04em] md:text-[26px] md:leading-[30px]">{CAMPAIGN.brand}</span>
            </div>
          </Cover>

          <div className="mt-3.5 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[15px] font-semibold tracking-[-0.02em] md:text-[16px]">{CAMPAIGN.title}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Chip tone="good">{CAMPAIGN.rate} · est.</Chip>
                <Chip>{CAMPAIGN.teamCap}, est.</Chip>
                <Chip>{CAMPAIGN.ends}</Chip>
              </div>
            </div>
            <span className="lp-pill h-9 px-4 text-[13px] max-sm:w-full">
              Join campaign <ArrowRight size={14} aria-hidden />
            </span>
          </div>

          {/* match */}
          <div className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[12px] border border-[var(--lp-hair)] bg-[var(--lp-bg)] p-2.5 md:p-3">
            <span className="flex shrink-0 -space-x-2">
              <Avatar face={ME.face} size={32} ring />
              <Avatar face={PARTNER.face} size={32} ring />
            </span>
            <div className="min-w-[180px] flex-1 text-[12.5px] leading-[18px]">
              <p>
                <span className="text-[var(--lp-muted)]">Your match:</span> <span className="font-semibold">{PARTNER.name}</span>, via {MUTUAL.name}
              </p>
              <p className="text-[var(--lp-muted)]">One friend away · you both film quick recipes</p>
            </div>
            <Chip tone="good">intro bonus {CAMPAIGN.bonus} est.</Chip>
          </div>

          {/* trending */}
          <div className="mt-4">
            <div className="flex items-center justify-between">
              <p className="text-[12.5px] font-semibold">Trending for this campaign</p>
              <LiveDot live={live} />
            </div>
            <div className="mt-2 grid grid-cols-4 gap-2 md:grid-cols-5">
              {clips.slice(0, 5).map((c, i) => (
                <ClipTile key={c.key} clip={c} size="sm" className={cn(i === 4 && "max-md:hidden")} />
              ))}
            </div>
          </div>
        </div>

        {/* Ask Stan */}
        <div className="border-t border-[var(--lp-hair)] bg-[var(--lp-bg)] p-3 md:border-l md:border-t-0">
          <AskPanel tag="Food" className="h-full shadow-none">
            <AskThread
              delay={900}
              ask="Find me a campaign and someone to film it with"
              steps={[
                { label: "Found 3 campaigns in Food", meta: "42 open" },
                { label: `Matched you with Omar (via ${MUTUAL.name})`, meta: "1 friend away" },
                { label: "Drafted your intro", meta: "ready" },
              ]}
              reply={
                <>
                  <span className="font-semibold">{CAMPAIGN.brand}</span> fits your kitchen videos. Omar films food too, and Mateo knows you both.
                </>
              }
            />
          </AskPanel>
        </div>
      </div>
    </div>
  );
}
