import Link from "next/link";
import { ButtonLink } from "@/components/ui/Button";

export function LandingNav() {
  return (
    <header className="glass fixed inset-x-0 top-0 z-40 h-14 border-x-0 border-t-0">
      <nav aria-label="Main" className="mx-auto flex h-full max-w-[1280px] items-center justify-between px-4 md:px-6 lg:px-[72px]">
        <Link href="/" className="font-display text-[22px] leading-none tracking-[-0.01em]" aria-label="Weft, home">
          Weft
        </Link>
        <div className="flex items-center gap-2 sm:gap-4">
          <Link
            href="/campaigns"
            className="rounded-full px-2 py-2 text-[13px] text-muted transition-colors duration-[160ms] hover:text-text"
          >
            Campaigns
          </Link>
          <Link
            href="/explore?demo=1"
            className="hidden rounded-full px-2 py-2 text-[13px] text-muted transition-colors duration-[160ms] hover:text-text min-[400px]:inline"
          >
            Try demo
          </Link>
          <ButtonLink href="/upload" size="sm">
            Build your web
          </ButtonLink>
        </div>
      </nav>
    </header>
  );
}
