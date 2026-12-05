"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { Wordmark } from "@/components/shell/Wordmark";
import { cn } from "@/components/ui/cn";

const LINKS = [
  { href: "#how", label: "How it works" },
  { href: "#campaigns", label: "Campaigns" },
  { href: "/explore?demo=1", label: "Try the demo" },
  { href: "/brand", label: "For brands" },
];

export function LandingNav() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  return (
    <header
      className={cn(
        "sticky top-0 z-40 transition-[background-color,box-shadow] duration-200",
        scrolled
          ? "bg-bg/80 shadow-[0_1px_0_var(--lp-hair)] backdrop-blur-xl supports-[backdrop-filter]:bg-bg/70"
          : "bg-bg",
      )}
    >
      <nav aria-label="Main" className="mx-auto flex h-[72px] max-w-[1180px] items-center gap-4 px-4 md:px-10">
        <Wordmark href="/" />
        <div className="ml-auto flex items-center gap-1 md:gap-2">
          <ul className="hidden items-center md:flex">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  className="rounded-pill px-3 py-2 text-[15px] text-[var(--lp-body)] transition-colors duration-150 hover:text-[var(--lp-text)]"
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
          <ThemeToggle compact />
          <Link href="/brand" className="h-10 rounded-pill px-3 py-2 text-[15px] leading-6 text-[var(--lp-body)] transition-colors duration-150 hover:text-[var(--lp-text)] md:hidden">
            Brands
          </Link>
          <Link href="/start" className="lp-pill h-10 px-4 text-[15px] md:h-11 md:px-5 md:text-[16px]">
            Get started
          </Link>
        </div>
      </nav>
    </header>
  );
}
