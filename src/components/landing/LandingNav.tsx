import Link from "next/link";
import { ButtonLink } from "@/components/ui/Button";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { Wordmark } from "@/components/shell/Wordmark";

const LINKS = [
  { href: "#how", label: "How it works" },
  { href: "/matches", label: "People to meet" },
  { href: "/campaigns", label: "Campaigns" },
  { href: "#privacy", label: "Privacy" },
];

export function LandingNav() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-bg/85 backdrop-blur-md supports-[backdrop-filter]:bg-bg/75">
      <nav aria-label="Main" className="mx-auto flex h-16 max-w-[1200px] items-center gap-6 px-4 md:px-6">
        <Wordmark href="/" />
        <ul className="hidden flex-1 items-center gap-1 lg:flex">
          {LINKS.map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                className="rounded-md px-3 py-2 text-[14px] text-muted transition-colors duration-[160ms] hover:bg-surface-2 hover:text-text"
              >
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden md:block">
            <ThemeToggle />
          </span>
          <span className="md:hidden">
            <ThemeToggle compact />
          </span>
          <span className="hidden sm:block">
            <ButtonLink href="/explore?demo=1" variant="secondary" size="sm" className="h-9 px-3.5">
              Try the demo
            </ButtonLink>
          </span>
          <ButtonLink href="/upload" size="sm" className="h-9 px-3.5">
            Build your web
          </ButtonLink>
        </div>
      </nav>
    </header>
  );
}
