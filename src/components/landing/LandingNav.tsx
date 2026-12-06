"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { Wordmark } from "@/components/shell/Wordmark";
import { cn } from "@/components/ui/cn";
import { AccountMenu } from "@/components/account/AccountMenu";

const LINKS = [
  { href: "/#how", label: "How it works" },
  { href: "/#viral", label: "Going viral" },
  { href: "/#campaigns", label: "For brands" },
  { href: "/explore?demo=1", label: "Try the demo" },
];

/**
 * Landing header. `tone="sun"` is the bright home page: yellow at the top, frosted white once scrolled,
 * and no theme switch (the home page stays bright in both themes).
 */
export function LandingNav({ tone = "default" }: { tone?: "default" | "sun" }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  const sun = tone === "sun";

  return (
    <header
      className={cn(
        "sticky top-0 z-40 transition-[background-color,box-shadow] duration-200",
        sun
          ? scrolled
            ? "bg-white/85 shadow-[0_2px_0_var(--ink)] backdrop-blur-xl"
            : "bg-[var(--sun)]"
          : scrolled
            ? "bg-bg/80 shadow-[0_1px_0_var(--lp-hair)] backdrop-blur-xl supports-[backdrop-filter]:bg-bg/70"
            : "bg-bg",
      )}
    >
      <nav aria-label="Main" className="mx-auto flex h-[72px] max-w-[1240px] items-center gap-4 px-4 md:px-10">
        <Wordmark href="/" textClassName={sun ? "text-[var(--ink)] [&>span]:text-[var(--lp-body)]" : undefined} />
        <div className="ml-auto flex items-center gap-1 md:gap-2">
          <ul className="hidden items-center lg:flex">
            {(sun ? LINKS : LINKS.filter((l) => !l.href.startsWith("/#viral"))).map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  className={cn(
                    "rounded-pill px-3 py-2 text-[15px] transition-colors duration-150",
                    sun ? "font-semibold text-[var(--ink)] hover:underline hover:decoration-2 hover:underline-offset-4" : "text-[var(--lp-body)] hover:text-[var(--lp-text)]",
                  )}
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
          {!sun && <ThemeToggle compact />}
          <AccountMenu
            pillClass={sun ? "sc-btn sc-btn-ink h-10 px-4 text-[15px] md:h-11 md:px-5" : undefined}
            linkClass={sun ? "font-semibold text-[var(--ink)] hover:underline hover:decoration-2 hover:underline-offset-4" : undefined}
          />
        </div>
      </nav>
    </header>
  );
}
