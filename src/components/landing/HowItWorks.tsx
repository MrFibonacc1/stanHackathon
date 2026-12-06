"use client";

import { ArrowRight, Check, Clapperboard, Eye, FileText, Link2, Zap } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { CAMPAIGN, CAMPAIGNS, ME, MUTUAL, PARTNER } from "./content";
import { AskPanel, AskThread, Avatar, Chip, Container, Eyebrow, type ChatStep } from "./parts";
import { ClipTile, LiveDot, useTrending } from "./Trending";

interface Step {
  id: string;
  eyebrow: string;
  title: string;
  line: string;
  tag: string;
  ask: string;
  steps: ChatStep[];
  reply: ReactNode;
  Panel: () => ReactNode;
}

const STEPS: Step[] = [
  {
    id: "pick",
    eyebrow: "Browse",
    title: "Pick a campaign.",
    line: "Brands post campaigns with an estimated reward per 1K views. Pick one that fits what you already film.",
    tag: "Campaigns",
    ask: "Find me a food campaign",
    steps: [
      { label: "Searched open campaigns", meta: "42 open" },
      { label: "Found 3 in Food & Cooking", meta: "fits you" },
    ],
    reply: (
      <>
        <b>{CAMPAIGN.brand}</b> is the best fit: {CAMPAIGN.rate} est., {CAMPAIGN.ends.toLowerCase()}.
      </>
    ),
    Panel: CampaignList,
  },
  {
    id: "match",
    eyebrow: "Match",
    title: "Get matched one friend away.",
    line: `For ${CAMPAIGN.brand}, we find a creator who fits and a friend you share who can introduce you.`,
    tag: CAMPAIGN.brand,
    ask: `Who should I film ${CAMPAIGN.brand} with?`,
    steps: [
      { label: "Checked creators one friend away", meta: "38 fit" },
      { label: `Matched ${PARTNER.name}`, meta: `via ${MUTUAL.name}` },
      { label: `Drafted an intro for ${MUTUAL.name}`, meta: "ready" },
    ],
    reply: (
      <span className="text-[var(--lp-body)]">
        &ldquo;Hey Mateo, could you intro me to Omar? We&rsquo;d film the {CAMPAIGN.brand} campaign together.&rdquo;
      </span>
    ),
    Panel: MatchCard,
  },
  {
    id: "film",
    eyebrow: "Create",
    title: "Film what's working.",
    line: "See the videos trending for this campaign, why they went viral, and a script written for the two of you.",
    tag: CAMPAIGN.brand,
    ask: "What should Omar and I film?",
    steps: [
      { label: "Watched 12 trending food videos", meta: "this week" },
      { label: "Found why the top 3 went viral", meta: "hook, voices" },
      { label: "Wrote a 32-second script", meta: "for 2" },
    ],
    reply: <>Open on the finished dish, then cook it backwards. You present, Omar reacts.</>,
    Panel: FilmCard,
  },
  {
    id: "track",
    eyebrow: "Track",
    title: "Track it together.",
    line: "Link the video once. Views and the estimated reward show the same for both of you.",
    tag: CAMPAIGN.brand,
    ask: `How is our ${CAMPAIGN.brand} video doing?`,
    steps: [
      { label: "Tracked 1 video", meta: "TikTok" },
      { label: "214K views in 3 days", meta: "rising" },
      { label: "Split evenly with Omar", meta: "50 / 50" },
    ],
    reply: <>You&rsquo;re each at about $321 est. so far, plus the {CAMPAIGN.bonus} intro bonus.</>,
    Panel: TrackCard,
  },
];

export function HowItWorks() {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLElement | null)[]>([]);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    refs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  const s = STEPS[active];

  return (
    <Container id="how" label="how-title" className="mt-28 md:mt-40">
      <Eyebrow>How it works</Eyebrow>
      <h2 id="how-title" className="mt-1 text-[30px] font-semibold leading-[36px] tracking-[-0.04em] md:text-[40px] md:leading-[46px]">
        You pick the campaign. <span className="text-[var(--lp-muted)]">Stan finds your partner.</span>
      </h2>

      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
        <ol className="flex flex-col gap-6">
          {STEPS.map((step, i) => (
            <li
              key={step.id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              data-i={i}
              className={cn(
                "rounded-[24px] border border-[var(--lp-hair)] bg-[var(--lp-window)] p-2.5 shadow-[var(--lp-shadow)] transition-opacity duration-500 md:p-3",
                i !== active && "lg:opacity-60",
              )}
            >
              <div className="grid min-h-[300px] grid-cols-[minmax(0,1fr)] place-items-center overflow-hidden rounded-[16px] bg-[var(--lp-card)] p-4 md:min-h-[360px] md:p-8">
                <step.Panel />
              </div>
              <div className="px-3 pb-3 pt-5 md:px-4">
                <Eyebrow>{step.eyebrow}</Eyebrow>
                <h3 className="mt-0.5 text-[22px] font-semibold leading-[28px] tracking-[-0.03em] md:text-[26px] md:leading-[32px]">{step.title}</h3>
                <p className="mt-1.5 max-w-[520px] text-[15px] leading-[23px] text-[var(--lp-body)]">{step.line}</p>
              </div>
              {/* phones and tablets: the chat sits under its step */}
              <div className="px-1 pb-1 lg:hidden">
                <AskPanel tag={step.tag} input={false} className="shadow-none">
                  <AskThread ask={step.ask} steps={step.steps} reply={step.reply} />
                </AskPanel>
              </div>
            </li>
          ))}
        </ol>

        {/* desktop: one sticky chat that follows the step in view */}
        <div className="hidden lg:block">
          <div className="sticky top-24">
            <AskPanel tag={s.tag} className="min-h-[400px]">
              <div key={s.id}>
                <AskThread ask={s.ask} steps={s.steps} reply={s.reply} />
              </div>
            </AskPanel>
            <ol className="mt-4 flex justify-center gap-1.5" aria-hidden>
              {STEPS.map((x, i) => (
                <li key={x.id} className={cn("h-1.5 rounded-full transition-all duration-300", i === active ? "w-5 bg-[var(--lp-text)]" : "w-1.5 bg-[var(--lp-hair)]")} />
              ))}
            </ol>
          </div>
        </div>
      </div>
    </Container>
  );
}

/* ---------- product fragments ---------- */

function Frame({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("w-full max-w-[480px] rounded-[16px] border border-[var(--lp-hair)] bg-[var(--lp-window)] shadow-[var(--lp-shadow)]", className)}>{children}</div>;
}

function CampaignList() {
  return (
    <Frame className="p-2">
      <p className="px-2.5 pb-2 pt-1.5 text-[12px] font-medium text-[var(--lp-muted)]">Open campaigns · Food first</p>
      <ul className="flex flex-col gap-1">
        {CAMPAIGNS.map((c) => (
          <li
            key={c.brand}
            className={cn("flex items-center gap-3 rounded-[12px] px-2.5 py-2.5", c.pick ? "bg-[var(--lp-card)] ring-1 ring-[var(--lp-hair)]" : "")}
          >
            <span
              aria-hidden
              className="grid size-9 shrink-0 place-items-center rounded-[10px] text-[13px] font-bold text-white"
              style={{ background: `linear-gradient(140deg, oklch(0.66 0.15 ${c.hue}), oklch(0.48 0.15 ${c.hue - 14}))` }}
            >
              {c.brand[0]}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold">{c.brand}</span>
              <span className="block text-[12px] text-[var(--lp-muted)]">
                {c.niche} · ends {c.ends}
              </span>
            </span>
            <Chip tone={c.pick ? "good" : "plain"}>{c.rate} est.</Chip>
          </li>
        ))}
      </ul>
    </Frame>
  );
}

function MatchCard() {
  return (
    <Frame className="p-4 md:p-5">
      <p className="text-[12px] font-medium text-[var(--lp-muted)]">
        Your match for <span className="text-[var(--lp-text)]">{CAMPAIGN.brand}</span>
      </p>
      <div className="mt-4 flex items-center justify-center gap-2 sm:gap-3">
        <Person face={ME.face} name="You" />
        <span className="flex flex-col items-center gap-1 px-1">
          <span className="h-px w-8 bg-[var(--lp-frame-border)] sm:w-12" />
        </span>
        <Person face={MUTUAL.face} name={`via ${MUTUAL.name}`} small />
        <span className="flex flex-col items-center gap-1 px-1">
          <span className="h-px w-8 bg-[var(--lp-frame-border)] sm:w-12" />
        </span>
        <Person face={PARTNER.face} name={PARTNER.name.split(" ")[0]} />
      </div>
      <ul className="mt-5 flex flex-col gap-1.5 text-[13px] leading-[19px]">
        {["You both film quick weeknight recipes", "Omar edits, you present", "Mateo knows you both well"].map((t) => (
          <li key={t} className="flex items-center gap-2">
            <Check size={14} className="shrink-0 text-[var(--lp-good)]" aria-hidden />
            {t}
          </li>
        ))}
      </ul>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <Chip tone="good">Intro bonus {CAMPAIGN.bonus} each · est.</Chip>
        <span className="lp-pill h-9 px-4 text-[13px]">
          Ask {MUTUAL.name} for an intro <ArrowRight size={14} aria-hidden />
        </span>
      </div>
    </Frame>
  );
}

function Person({ face, name, small }: { face: typeof ME.face; name: string; small?: boolean }) {
  return (
    <span className="flex flex-col items-center gap-1.5">
      <Avatar face={face} size={small ? 36 : 52} />
      <span className={cn("whitespace-nowrap text-[12px]", small ? "text-[var(--lp-muted)]" : "font-semibold")}>{name}</span>
    </span>
  );
}

function FilmCard() {
  const { clips, live } = useTrending();
  return (
    <div className="grid w-full max-w-[560px] gap-3 sm:grid-cols-[minmax(0,1fr)_200px]">
      <Frame className="p-3">
        <div className="flex items-center justify-between">
          <p className="text-[12px] font-medium text-[var(--lp-muted)]">Trending for {CAMPAIGN.brand}</p>
          <LiveDot live={live} />
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {clips.slice(0, 3).map((c) => (
            <ClipTile key={c.key} clip={c} />
          ))}
        </div>
        <div className="mt-3 rounded-[12px] bg-[var(--lp-card)] p-3">
          <p className="flex items-center gap-1.5 text-[12.5px] font-semibold">
            <Zap size={13} aria-hidden /> Why it went viral
          </p>
          <ul className="mt-1.5 flex flex-col gap-1 text-[12px] leading-[17px] text-[var(--lp-body)]">
            <li>First 10 seconds: the finished dish, then the recipe</li>
            <li>Two voices: one cooks, one reacts</li>
            <li>Under 40 seconds, captions on</li>
          </ul>
        </div>
      </Frame>
      <Frame className="p-3">
        <p className="flex items-center gap-1.5 text-[12.5px] font-semibold">
          <FileText size={13} aria-hidden /> Script · 32s
        </p>
        <ol className="mt-2 flex flex-col gap-2 text-[12px] leading-[17px]">
          {[
            ["0:00", "Omar: “Three ingredients. Ten minutes.”"],
            ["0:03", "Maya cooks, Omar reacts"],
            ["0:20", `Both taste, show the ${CAMPAIGN.brand} jar`],
            ["0:29", "“Which one next?” in captions"],
          ].map(([t, l]) => (
            <li key={t} className="flex gap-2">
              <span className="tabular-nums w-8 shrink-0 text-[var(--lp-muted)]">{t}</span>
              <span>{l}</span>
            </li>
          ))}
        </ol>
        <span className="mt-3 flex items-center gap-1.5 text-[11.5px] text-[var(--lp-muted)]">
          <Clapperboard size={12} aria-hidden /> Written for you and Omar
        </span>
      </Frame>
    </div>
  );
}

function TrackCard() {
  const { clips } = useTrending();
  const clip = clips[0];
  return (
    <Frame className="p-3 md:p-4">
      <div className="flex gap-3">
        <div className="w-[72px] shrink-0">{clip && <ClipTile clip={{ ...clip, views: undefined, href: undefined }} />}</div>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-medium text-[var(--lp-muted)]">{CAMPAIGN.brand} · tracked video</p>
          <p className="mt-0.5 text-[15px] font-semibold leading-[20px]">3-ingredient weeknight pasta</p>
          <p className="mt-2 flex items-center gap-1.5 text-[13px]">
            <Eye size={14} aria-hidden />
            <span className="tabular-nums font-semibold">214,300</span> views
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-[12px] text-[var(--lp-muted)]">
            <Link2 size={12} aria-hidden /> tiktok.com/@mayacooks/…
          </p>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {[ME, PARTNER].map((p) => (
          <div key={p.name} className="rounded-[12px] bg-[var(--lp-card)] p-3">
            <span className="flex items-center gap-2">
              <Avatar face={p.face} size={24} />
              <span className="truncate text-[12.5px] font-semibold">{p.name.split(" ")[0]}</span>
            </span>
            <p className="tabular-nums mt-2 text-[20px] font-semibold tracking-[-0.03em]">$321.45</p>
            <p className="text-[11.5px] text-[var(--lp-muted)]">est. reward · {CAMPAIGN.bonus} intro bonus</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11.5px] text-[var(--lp-muted)]">
        214,300 views × {CAMPAIGN.rate}, split evenly. Same numbers on both screens.
      </p>
    </Frame>
  );
}
