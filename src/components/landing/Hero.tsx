import { ArrowRight, Lock } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { AmbientWeb } from "./AmbientWeb";
import { LayerChips } from "./LayerChips";

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="mx-auto w-full max-w-[1200px] px-4 pt-14 md:px-6 md:pt-24">
      <div className="mx-auto flex max-w-[820px] flex-col items-center text-center">
        <p className="animate-rise inline-flex h-8 items-center gap-2 rounded-pill border border-border bg-surface px-3 text-[13px] text-muted shadow-sm">
          <span aria-hidden className="size-1.5 rounded-full bg-accent" />
          LinkedIn + Instagram, as one living web
        </p>
        <h1
          id="hero-title"
          className="display animate-rise mt-6 text-[38px] leading-[1.04] text-text [animation-delay:60ms] sm:text-[52px] md:text-[64px]"
        >
          Everyone you know, and how you{" "}
          <em className="font-display text-[1.08em] font-normal italic tracking-[-0.01em]">know</em> them.
        </h1>
        <p className="animate-rise mt-5 max-w-[560px] text-[17px] leading-[26px] text-muted [animation-delay:120ms] md:text-[18px] md:leading-[28px]">
          Drop in your exports. See your people as a 3D web, and the exact chain of friends that links you to anyone.
        </p>
        <div className="animate-rise mt-8 flex w-full flex-col items-stretch gap-2.5 [animation-delay:180ms] sm:w-auto sm:flex-row sm:items-center">
          <ButtonLink href="/upload" size="lg">
            Build your web <ArrowRight size={17} strokeWidth={2} aria-hidden />
          </ButtonLink>
          <ButtonLink href="/explore?demo=1" variant="secondary" size="lg">
            Explore the demo web
          </ButtonLink>
        </div>
        <p className="animate-rise mt-5 inline-flex items-center gap-2 text-[13px] leading-[18px] text-muted [animation-delay:240ms]">
          <Lock size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
          Read in your browser. Emails and phone numbers never leave it.
        </p>
      </div>

      {/* the live web, framed like a product window */}
      <div className="animate-rise relative mx-auto mt-12 max-w-[1100px] [animation-delay:300ms] md:mt-16">
        <div className="relative h-[380px] overflow-hidden rounded-xl border border-border bg-panel shadow-md sm:h-[460px] md:h-[560px]">
          <AmbientWeb className="absolute inset-0" />

          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3 md:p-4">
            <span className="glass inline-flex h-8 items-center gap-2 rounded-pill px-3 text-[12px] font-medium">
              <span aria-hidden className="relative flex size-2">
                <span className="absolute inset-0 animate-ping rounded-full bg-success/60" />
                <span className="relative size-2 rounded-full bg-success" />
              </span>
              Demo web · 150 people
            </span>
            <div className="glass hidden w-[230px] rounded-lg p-3 text-left shadow-sm sm:block">
              <p className="text-[12px] text-muted">Warmest path to</p>
              <p className="text-[14px] font-semibold">Sara Khan</p>
              <p className="num mt-2 text-[12px] text-text">
                You <span className="text-faint">→</span> Ali <span className="text-faint">→</span> Sara
              </p>
              <div className="mt-2 flex items-center gap-1.5">
                <span className="h-1 flex-1 rounded-full bg-accent" />
                <span className="h-1 flex-1 rounded-full bg-accent" />
                <span className="h-1 flex-1 rounded-full bg-surface-3" />
              </div>
              <p className="mt-1.5 text-[11px] text-muted">2 steps · Ali can introduce you</p>
            </div>
          </div>

          <div className="absolute inset-x-0 bottom-0 p-3 md:p-4">
            <LayerChips className="flex flex-wrap gap-1.5" />
          </div>
        </div>
      </div>
    </section>
  );
}
