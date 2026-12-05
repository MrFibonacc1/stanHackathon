import { Building2, Check, Compass, Home, Megaphone, MessageCircle, Network, Send, Sparkles, Upload, Users } from "lucide-react";
import { WeftMark } from "@/components/shell/Wordmark";
import { cn } from "@/components/ui/cn";
import { MiniWeb } from "./MiniWeb";

/** Small round initials avatar sized for the mocks. */
export function Face({ name, tone = 0, size = 28 }: { name: string; tone?: number; size?: number }) {
  const tones = [
    "bg-[#e6eefc] text-[#2457b3] dark:bg-[#1f2c40] dark:text-[#8fb8ff]",
    "bg-[#fbe7ef] text-[#a8285f] dark:bg-[#3a2230] dark:text-[#ff9cc2]",
    "bg-[#e5f5f1] text-[#0f7a6e] dark:bg-[#18332f] dark:text-[#6fe0cf]",
    "bg-[#efeafd] text-[#5a3fc0] dark:bg-[#2a2440] dark:text-[#c3b2ff]",
    "bg-[#fbeee2] text-[#a9551c] dark:bg-[#3a2a1e] dark:text-[#ffbd8a]",
  ];
  const ini = name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("");
  return (
    <span
      aria-hidden
      className={cn("inline-grid shrink-0 place-items-center rounded-full font-semibold", tones[tone % tones.length])}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
    >
      {ini}
    </span>
  );
}

/** The "You → Priya → Valentina" person card from the Ask Stan answer. */
export function RouteCard({ className }: { className?: string }) {
  return (
    <div className={cn("rounded-xl border border-[var(--lp-hair)] bg-[var(--lp-window)] p-3 shadow-sm", className)}>
      <div className="flex items-center gap-2.5">
        <Face name="Valentina Ruiz" tone={1} size={32} />
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold leading-4">Valentina Ruiz</p>
          <p className="truncate text-[11.5px] leading-4 text-muted">Design lead at Framekit · posts weekly</p>
        </div>
        <span className="num ml-auto shrink-0 whitespace-nowrap rounded-pill bg-accent-soft px-2 py-0.5 text-[11px] text-accent">2 steps</span>
      </div>
      <p className="num mt-2.5 flex items-center gap-1.5 text-[12px]">
        <span className="text-accent">You</span>
        <span className="text-faint">→</span>
        <span>Priya</span>
        <span className="text-faint">→</span>
        <span>Valentina</span>
      </p>
      <div className="mt-2 flex gap-1">
        <span className="h-1 flex-1 rounded-full bg-accent" />
        <span className="h-1 flex-1 rounded-full bg-accent" />
      </div>
      <div className="mt-3 flex items-center gap-2">
        <span className="lp-pill h-7 px-3 text-[12px]">Ask Priya for an intro</span>
        <span className="text-[11.5px] text-muted">Same studio, 4 yrs</span>
      </div>
    </div>
  );
}

export function ToolStep({ label, meta }: { label: string; meta: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-[var(--lp-hair)] bg-[var(--lp-window)] px-2.5 py-1.5 text-[12px]">
      <Check size={13} strokeWidth={2.25} className="text-success" aria-hidden />
      <span className="font-medium">{label}</span>
      <span className="num ml-auto text-[11px] text-faint">{meta}</span>
    </div>
  );
}

const NAV = [
  { Icon: Home, label: "Home" },
  { Icon: Network, label: "Your web", on: true },
  { Icon: Sparkles, label: "Ask Stan" },
  { Icon: Users, label: "People to meet" },
  { Icon: Megaphone, label: "Campaigns" },
  { Icon: Upload, label: "Add your data" },
];
const VIEWS = [
  { Icon: Send, label: "Outreach" },
  { Icon: Building2, label: "Companies" },
  { Icon: Compass, label: "Gaps" },
];

/** A realistic, static mock of the Stan Campaigns app: sidebar, the web, and the Ask Stan chat. */
export function AppMock() {
  return (
    <div aria-hidden className="flex flex-col overflow-hidden rounded-[16px] sm:flex-row border border-[var(--lp-hair)] bg-[var(--lp-window)] text-left shadow-[0_24px_60px_-20px_rgba(0,0,0,0.25)]">
      {/* sidebar */}
      <div className="hidden w-[188px] shrink-0 flex-col border-r border-[var(--lp-hair)] bg-bg p-3 lg:flex">
        <div className="flex items-center gap-2 px-1.5 py-1">
          <WeftMark size={20} />
          <span className="font-display text-[19px] leading-none">Stan Campaigns</span>
        </div>
        <ul className="mt-4 space-y-0.5">
          {NAV.map(({ Icon, label, on }) => (
            <li
              key={label}
              className={cn(
                "flex h-8 items-center gap-2 rounded-lg px-2 text-[12.5px]",
                on ? "border border-[var(--lp-hair)] bg-surface font-medium shadow-sm dark:bg-surface-3" : "text-muted",
              )}
            >
              <Icon size={15} strokeWidth={1.75} aria-hidden />
              {label}
            </li>
          ))}
        </ul>
        <p className="mt-4 px-2 text-[11px] font-medium text-faint">Views</p>
        <ul className="mt-1 space-y-0.5">
          {VIEWS.map(({ Icon, label }) => (
            <li key={label} className="flex h-8 items-center gap-2 rounded-lg px-2 text-[12.5px] text-muted">
              <Icon size={15} strokeWidth={1.75} aria-hidden />
              {label}
            </li>
          ))}
        </ul>
        <div className="mt-auto flex items-center gap-2 border-t border-[var(--lp-hair)] px-1 pt-3">
          <Face name="Maya Chen" tone={0} size={24} />
          <span className="text-[12px] font-medium">Maya Chen</span>
        </div>
      </div>

      {/* web */}
      <div className="relative h-[210px] flex-none overflow-hidden bg-panel sm:h-auto sm:min-h-[440px] sm:flex-1">
        <MiniWeb className="absolute inset-0 h-full w-full" />
        <div className="absolute left-3 top-3 flex items-center gap-1.5">
          <span className="inline-flex h-7 items-center gap-1.5 rounded-pill border border-[var(--lp-hair)] bg-[var(--lp-window)] px-2.5 text-[11.5px] font-medium">
            <span className="size-1.5 rounded-full bg-success" aria-hidden /> 1,284 people
          </span>
          <span className="inline-flex h-7 items-center rounded-pill border border-[var(--lp-hair)] bg-[var(--lp-window)] p-0.5 text-[11px]">
            <span className="rounded-pill bg-surface-3 px-2 py-0.5 font-medium">2D</span>
            <span className="px-2 py-0.5 text-muted">3D</span>
          </span>
        </div>
        <div className="absolute bottom-3 left-3 flex flex-wrap gap-1.5 text-[11px]">
          {[
            ["LinkedIn", "--l-linkedin"],
            ["Instagram", "--l-ig-followers"],
            ["School", "--l-school"],
            ["Company", "--l-company"],
          ].map(([l, v]) => (
            <span key={l} className="inline-flex h-6 items-center gap-1.5 rounded-pill border border-[var(--lp-hair)] bg-[var(--lp-window)] px-2">
              <span className="size-1.5 rounded-full" style={{ background: `var(${v})` }} aria-hidden />
              {l}
            </span>
          ))}
        </div>
      </div>

      {/* Ask Stan chat */}
      <div className="flex w-full shrink-0 flex-col border-t border-[var(--lp-hair)] bg-bg sm:border-l sm:border-t-0 sm:w-[300px] md:w-[330px]">
        <div className="flex items-center gap-1 border-b border-[var(--lp-hair)] px-3 py-2">
          <span className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-surface-2 px-2.5 text-[12px] font-medium">
            <Sparkles size={13} strokeWidth={1.75} aria-hidden /> Ask Stan
          </span>
          <span className="px-2.5 text-[12px] text-muted">Paths</span>
          <span className="px-2.5 text-[12px] text-muted">Notes</span>
        </div>
        <div className="flex flex-1 flex-col gap-2.5 p-3">
          <p className="ml-auto max-w-[86%] rounded-2xl rounded-br-md bg-surface-2 px-3 py-2 text-[12.5px] leading-[18px]">
            I want to film with a designer who makes videos. Who can introduce me?
          </p>
          <ToolStep label="Searched your web" meta="14 people" />
          <ToolStep label="Found the warmest path" meta="2 steps" />
          <p className="text-[12.5px] leading-[18px] text-muted">
            <span className="text-[var(--lp-text)]">Valentina is your best match.</span> Priya worked with her for four years and
            talks to you every week.
          </p>
          <RouteCard />
          <div className="mt-auto flex items-center gap-2 rounded-xl border border-[var(--lp-hair)] bg-[var(--lp-window)] py-1.5 pl-3 pr-1.5">
            <span className="flex-1 text-[12px] text-faint">Ask for another path…</span>
            <span className="grid size-6 place-items-center rounded-full bg-[var(--lp-pill)] text-[var(--lp-pill-ink)]">
              <MessageCircle size={12} strokeWidth={2} aria-hidden />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
