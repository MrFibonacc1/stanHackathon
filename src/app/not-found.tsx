import type { Metadata } from "next";
import { Wordmark } from "@/components/shell/Wordmark";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { ButtonLink } from "@/components/ui/Button";

export const metadata: Metadata = {
  title: "Page not found",
};

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <header className="mx-auto flex h-16 w-full max-w-[1040px] items-center justify-between px-4 md:px-6">
        <Wordmark href="/" />
        <ThemeToggle compact />
      </header>
      <main className="mx-auto flex w-full max-w-[560px] flex-1 flex-col justify-center px-4 pb-20 pt-6 text-center md:pt-10">
        <p className="label-caps">404</p>
        <h1 className="display mt-3 text-[36px] leading-[1.05] md:text-[52px]">This page is not here</h1>
        <p className="mx-auto mt-4 max-w-[440px] text-[15px] leading-[23px] text-muted">
          The link may be old or mistyped. Head home, or look around the demo web instead.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-2 sm:flex-row">
          <ButtonLink href="/" size="lg">Go home</ButtonLink>
          <ButtonLink href="/explore?demo=1" variant="secondary" size="lg">Try the demo</ButtonLink>
        </div>
      </main>
    </div>
  );
}
