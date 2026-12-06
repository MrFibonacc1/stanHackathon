"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Wordmark } from "@/components/shell/Wordmark";
import { cn } from "@/components/ui/cn";
import { AccountMenu } from "@/components/account/AccountMenu";

const LINKS = [
  { href: "/#how", label: "How it works" },
  { href: "/#brands", label: "For brands" },
];

/** Slim top bar: wordmark, two text links, account pill. */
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
        scrolled ? "bg-[var(--lp-bg)]/80 shadow-[0_1px_0_var(--lp-hair)] backdrop-blur-xl" : "bg-[var(--lp-bg)]",
      )}
    >
      <nav aria-label="Main" className="mx-auto flex h-16 max-w-[1280px] items-center gap-4 px-4 md:px-10">
        <Wordmark href="/" />
        <div className="ml-auto flex items-center gap-1 md:gap-2">
          <ul className="hidden items-center md:flex">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="px-3 py-2 text-[14px] text-[var(--lp-body)] transition-colors duration-150 hover:text-[var(--lp-text)]">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
          <AccountMenu pillClass="lp-pill h-9 px-4 text-[14px]" linkClass="text-[14px] text-[var(--lp-body)] hover:text-[var(--lp-text)]" />
        </div>
      </nav>
    </header>
  );
}
