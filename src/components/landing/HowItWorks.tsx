"use client";

import { ArrowUp, Loader2, Mic, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { Face, RouteCard, ToolStep } from "./AppMock";
import { MiniWeb } from "./MiniWeb";
import { Container, Eyebrow, Heading } from "./parts";

const ASK = "Someone in Toronto who makes design videos and might film with me.";

function AskMock() {
  return (
    <div className="flex h-full flex-col items-center justify-center px-4">
      <p className="lp-head text-center text-[22px] font-semibold tracking-[-0.04em] md:text-[26px]">Who do you want to meet?</p>
      <div className="mt-5 w-full max-w-[440px] rounded-[20px] border border-[var(--lp-hair)] bg-[var(--lp-window)] p-3 shadow-sm">
        <p className="min-h-[44px] text-[14px] leading-[22px]">
          {ASK}
          <span aria-hidden className="ml-0.5 inline-block h-4 w-px translate-y-0.5 animate-pulse bg-[var(--lp-text)]" />
        </p>
        <div className="mt-2 flex items-center gap-2">
          <span className="grid size-7 place-items-center rounded-full bg-surface-2 text-muted">
            <Mic size={14} strokeWidth={1.75} aria-hidden />
          </span>
          <span className="ml-auto grid size-7 place-items-center rounded-full bg-[var(--lp-pill)] text-[var(--lp-pill-ink)]">
            <ArrowUp size={14} strokeWidth={2} aria-hidden />
          </span>
        </div>
      </div>
      <div className="mt-4 flex max-w-[460px] flex-wrap justify-center gap-2">
        {["An investor who backs creators", "A brand manager at a coffee company", "Someone from my school in VC"].map((s) => (
          <span key={s} className="rounded-pill border border-[var(--lp-hair)] bg-[var(--lp-window)] px-3 py-1.5 text-[12.5px] text-[var(--lp-body)]">
            {s}
          </span>
        ))}
      </div>
    </div>
  );
}

const PEOPLE = [
  { name: "Valentina Ruiz", role: "Design lead · Framekit", chips: ["Same city", "Both follow @typewolf"], hop: "2 steps", hit: true },
  { name: "Jonah Mercer", role: "Motion designer · freelance", chips: ["Same school"], hop: "3 steps" },
  { name: "Lea Fournier", role: "Creative director · Northbound", chips: ["Ex-Shopify"], hop: "2 steps" },
  { name: "Kenji Watanabe", role: "YouTuber · design tutorials", chips: ["Design topics"], hop: "3 steps" },
];

function SearchMock() {
  return (
    <div className="flex h-full flex-col justify-center gap-2.5 px-4 md:px-12">
      {PEOPLE.map((p, i) => (
        <div
          key={p.name}
          className={cn(
            "lp-in flex items-center gap-3 rounded-xl border bg-[var(--lp-window)] p-3",
            p.hit ? "border-accent shadow-[0_0_0_3px_var(--accent-soft)]" : "border-[var(--lp-hair)]",
          )}
          style={{ animationDelay: `${i * 90}ms` }}
        >
          <Face name={p.name} tone={i + 1} size={34} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-semibold">{p.name}</p>
            <p className="truncate text-[12px] text-muted">{p.role}</p>
          </div>
          <div className="hidden gap-1 sm:flex">
            {p.chips.map((c) => (
              <span key={c} className="rounded-pill bg-surface-2 px-2 py-0.5 text-[11px] text-[var(--lp-body)]">
                {c}
              </span>
            ))}
          </div>
          <span className={cn("num shrink-0 text-[11.5px]", p.hit ? "text-accent" : "text-faint")}>{p.hop}</span>
        </div>
      ))}
    </div>
  );
}

function IntroMock() {
  return (
    <div className="relative h-full overflow-hidden">
      <MiniWeb className="absolute inset-0 h-full w-full" />
      <div className="absolute bottom-4 left-4 right-4 rounded-xl border border-[var(--lp-hair)] bg-[var(--lp-window)] p-3 shadow-md sm:left-auto sm:w-[300px]">
        <p className="text-[11.5px] font-medium text-muted">Intro draft · for Priya to send</p>
        <p className="mt-1.5 text-[13px] leading-[19px]">
          Hey Valentina! My friend Maya makes design videos in Toronto and would love to film one with you. Mind if I connect you two?
        </p>
        <div className="mt-2.5 flex gap-2">
          <span className="lp-pill h-7 px-3 text-[12px]">Copy</span>
          <span className="inline-flex h-7 items-center rounded-pill border border-[var(--lp-hair)] px-3 text-[12px]">Edit</span>
        </div>
      </div>
    </div>
  );
}

const STEPS: { label: string; title: string; body: string; mock: ReactNode }[] = [
  {
    label: "Ask",
    title: "Find anyone in a sentence.",
    body: "Say who you want to meet, the way you'd tell a friend. A role, a city, a brand, a vibe.",
    mock: <AskMock />,
  },
  {
    label: "Search",
    title: "Stan Campaigns searches your whole web.",
    body: "Everyone you know and everyone they know, across LinkedIn and Instagram, ranked by how warm the route is.",
    mock: <SearchMock />,
  },
  {
    label: "Introduce",
    title: "One friend makes the intro.",
    body: "See the exact path, who can vouch for you, and an intro they can send in one tap.",
    mock: <IntroMock />,
  },
];

function Chat({ step }: { step: number }) {
  return (
    <div className="flex h-[520px] flex-col overflow-hidden rounded-[20px] border border-[var(--lp-hair)] bg-[var(--lp-window)] shadow-[0_20px_50px_-24px_rgba(0,0,0,0.25)]">
      <div className="flex items-center gap-1 border-b border-[var(--lp-hair)] px-3 py-2.5">
        <span className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-surface-2 px-2.5 text-[12.5px] font-medium">
          <Sparkles size={13} strokeWidth={1.75} aria-hidden /> Ask Stan
        </span>
        <span className="ml-auto rounded-pill border border-[var(--lp-hair)] px-2 py-0.5 text-[11px] text-muted">Your web</span>
      </div>
      <div className="flex flex-1 flex-col gap-2.5 overflow-hidden p-3.5">
        <p className="ml-auto max-w-[88%] rounded-2xl rounded-br-md bg-surface-2 px-3 py-2 text-[13px] leading-[19px]">{ASK}</p>
        {step === 0 && (
          <p key="t" className="lp-in flex items-center gap-2 text-[12.5px] text-muted">
            <Loader2 size={13} className="animate-spin" aria-hidden /> Reading your web…
          </p>
        )}
        {step >= 1 && (
          <div key="s" className="lp-in space-y-1.5">
            <ToolStep label="Searched your web" meta="14 people" />
            <ToolStep label="Matched on city + topics" meta="4 strong" />
            {step >= 2 && <ToolStep label="Found the warmest path" meta="2 steps" />}
          </div>
        )}
        {step === 1 && (
          <p key="r" className="lp-in flex items-center gap-2 text-[12.5px] text-muted">
            <Loader2 size={13} className="animate-spin" aria-hidden /> Ranking routes…
          </p>
        )}
        {step >= 2 && (
          <div key="a" className="lp-in space-y-2.5">
            <p className="text-[13px] leading-[19px] text-muted">
              <span className="text-[var(--lp-text)]">Valentina Ruiz is your best match.</span> Priya worked with her for four years. I
              drafted the intro.
            </p>
            <RouteCard />
          </div>
        )}
        <div className="mt-auto flex items-center gap-2 rounded-xl border border-[var(--lp-hair)] py-1.5 pl-3 pr-1.5">
          <span className="flex-1 text-[12px] text-faint">Ask for another change…</span>
          <span className="grid size-6 place-items-center rounded-full bg-[var(--lp-pill)] text-[var(--lp-pill-ink)]">
            <ArrowUp size={12} strokeWidth={2} aria-hidden />
          </span>
        </div>
      </div>
    </div>
  );
}

export function HowItWorks() {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLElement | null)[]>([]);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.step));
        }
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    refs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <Container id="how" label="how-title" className="mt-36 md:mt-44">
      <Eyebrow>How it works</Eyebrow>
      <Heading id="how-title" className="mt-3">
        You ask. Stan Campaigns finds the way.
      </Heading>

      <div className="mt-12 grid gap-6 md:grid-cols-[minmax(0,1fr)_340px] lg:grid-cols-[minmax(0,1fr)_380px]">
        <ol className="space-y-6">
          {STEPS.map((s, i) => (
            <li
              key={s.label}
              ref={(el) => {
                refs.current[i] = el;
              }}
              data-step={i}
              className="overflow-hidden rounded-[20px] border border-[var(--lp-hair)] bg-[var(--lp-window)] p-2"
            >
              <div className="h-[340px] overflow-hidden lp-card rounded-[14px] md:h-[400px]">{s.mock}</div>
              <div className="px-4 pb-5 pt-4 md:px-5">
                <p className="text-[13px] font-medium text-[var(--lp-muted)]">
                  <span className="num mr-2">{String(i + 1).padStart(2, "0")}</span>
                  {s.label}
                </p>
                <h3 className="mt-1.5 text-[22px] font-semibold leading-7 tracking-[-0.03em] md:text-[24px]">{s.title}</h3>
                <p className="mt-1.5 max-w-[520px] text-[15px] leading-[23px] text-[var(--lp-body)]">{s.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="hidden md:block">
          <div className="sticky top-28">
            <Chat step={active} />
            <div className="mt-3 flex justify-center gap-1.5" aria-hidden>
              {STEPS.map((s, i) => (
                <span
                  key={s.label}
                  className={cn("h-1.5 rounded-full transition-all duration-300", i === active ? "w-6 bg-[var(--lp-text)]" : "w-1.5 bg-[var(--lp-hair)]")}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </Container>
  );
}
