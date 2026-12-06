import Link from "next/link";
import { ArrowRight, Building2, Sparkles } from "lucide-react";
import { cn } from "@/components/ui/cn";

/** The two ways in: creators build their web, brands fund campaigns. Used in the hero and on /start. */
export function EntryButtons({ className, size = "lg" }: { className?: string; size?: "md" | "lg" }) {
  const h = size === "lg" ? "h-14 px-6 text-[17px] md:h-[60px] md:px-7 md:text-[18px]" : "h-12 px-5 text-[16px]";
  return (
    <div className={cn("flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center sm:justify-center", className)}>
      <Link href="/signup?role=creator" className={cn("lp-pill", h)}>
        <Sparkles size={19} strokeWidth={1.75} aria-hidden />
        I&rsquo;m a creator
      </Link>
      <Link href="/signup?role=advertiser" className={cn("lp-pill-outline", h)}>
        <Building2 size={19} strokeWidth={1.75} aria-hidden />
        I&rsquo;m a brand
      </Link>
    </div>
  );
}

const CARDS = [
  {
    href: "/signup?role=creator",
    alt: { href: "/explore?demo=1", label: "or explore the demo web" },
    Icon: Sparkles,
    who: "I'm a creator",
    title: "Build your web, get matched to brand collabs",
    points: ["Map everyone you know and the warmest path to anyone", "Join brand campaigns with a collaborator one friend away", "Teams split the estimated reward evenly, intros earn a bonus"],
    cta: "Build your web",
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
