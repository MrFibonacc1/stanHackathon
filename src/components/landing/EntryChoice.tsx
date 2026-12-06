import Link from "next/link";
import { ArrowRight, Building2, Sparkles } from "lucide-react";
import { cn } from "@/components/ui/cn";

const CARDS = [
  {
    href: "/signup?role=creator",
    alt: { href: "/explore?demo=1", label: "or try the demo" },
    Icon: Sparkles,
    who: "I'm a creator",
    title: "Pick a campaign, get matched with a collaborator",
    points: ["Browse brand campaigns with estimated rewards per 1K views", "Get matched with a creator one friend away, plus an intro bonus", "See what's trending for each campaign and why it went viral"],
    cta: "Find a campaign",
  },
  {
    href: "/signup?role=advertiser",
    alt: { href: "/login", label: "already have an account? sign in" },
    Icon: Building2,
    who: "I'm a brand",
    title: "Learn your niche, fund creator campaigns",
    points: ["Tell us what you do, we research your niche", "See product features that could make it go viral", "Create campaigns with a fixed budget, no card needed"],
    cta: "Set up your brand",
  },
] as const;

/** Two big cards for the /start chooser. */
export function EntryCards() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {CARDS.map((c, i) => (
        <div key={c.href} className="lp-card flex flex-col rounded-[24px] p-6 md:p-8">
          <span className="grid size-11 place-items-center rounded-full border border-[var(--lp-hair)] bg-[var(--lp-window)]">
            <c.Icon size={20} strokeWidth={1.75} aria-hidden />
          </span>
          <p className="mt-5 text-[14px] font-medium text-[var(--lp-muted)]">{c.who}</p>
          <h2 className="mt-1 text-[24px] font-semibold leading-[30px] tracking-[-0.035em] md:text-[28px] md:leading-[34px]">{c.title}</h2>
          <ul className="mt-5 flex flex-col gap-2.5 text-[15px] leading-[22px] text-[var(--lp-body)]">
            {c.points.map((p) => (
              <li key={p} className="flex gap-2.5">
                <span aria-hidden className="mt-[9px] size-1.5 shrink-0 rounded-full bg-[var(--lp-text)] opacity-40" />
                {p}
              </li>
            ))}
          </ul>
          <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-3 pt-8">
            <Link href={c.href} className={cn(i === 0 ? "lp-pill" : "lp-pill-outline", "h-12 px-5 text-[16px]")}>
              {c.cta}
              <ArrowRight size={17} strokeWidth={1.75} aria-hidden />
            </Link>
            <Link href={c.alt.href} className="text-[14px] text-[var(--lp-body)] underline-offset-4 hover:text-[var(--lp-text)] hover:underline">
              {c.alt.label}
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}
