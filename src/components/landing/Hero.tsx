import { ButtonLink } from "@/components/ui/Button";
import { ArrowRightIcon, LockIcon } from "@/components/ui/icons";
import { AmbientWeb } from "./AmbientWeb";

export function Hero() {
  return (
    <section className="relative isolate flex min-h-[100svh] items-center overflow-hidden" aria-labelledby="hero-title">
      {/* Web sits behind; on desktop its dense centre is pushed right of the copy. */}
      <AmbientWeb className="absolute inset-y-0 left-0 right-0 -z-20 opacity-60 md:left-[24%] md:right-[-24%] md:opacity-100 md:[mask-image:linear-gradient(90deg,transparent,black_28%)]" />
      <div aria-hidden className="vignette absolute inset-0 -z-10" />
      <div
        aria-hidden
        className="absolute inset-y-0 left-0 -z-10 hidden w-[58%] md:block"
        style={{ background: "linear-gradient(90deg, var(--bg) 22%, transparent 100%)" }}
      />
      <div aria-hidden className="absolute inset-0 -z-10 bg-bg/55 md:hidden" />

      <div className="mx-auto w-full max-w-[1280px] px-4 pb-16 pt-28 md:px-6 lg:px-[72px]">
        <div className="mx-auto max-w-[620px] text-center md:mx-0 md:text-left">
          <p className="num animate-rise text-[12px] tracking-[0.08em] text-muted">6 WEBS / 3 DEGREES / 1 YOU</p>
          <h1
            id="hero-title"
            className="font-display animate-rise mt-6 text-[44px] leading-[48px] tracking-[-0.015em] [animation-delay:80ms] md:text-[72px] md:leading-[76px]"
          >
            Everyone you know, and how you <em>know</em> them.
          </h1>
          <p className="animate-rise mx-auto mt-6 max-w-[520px] text-[17px] leading-[26px] text-muted [animation-delay:160ms] md:mx-0">
            Upload your LinkedIn and Instagram exports. See your people as a living 3D web, and the exact chain of
            friends that links you to anyone.
          </p>
          <div className="animate-rise mt-8 flex flex-col items-stretch gap-3 [animation-delay:240ms] sm:flex-row sm:items-center sm:justify-center md:justify-start">
            <ButtonLink href="/upload" size="lg">
              Build your web <ArrowRightIcon />
            </ButtonLink>
            <ButtonLink href="/explore?demo=1" variant="ghost" size="lg" className="bg-bg/40">
              Explore the demo web
            </ButtonLink>
          </div>
          <p className="animate-rise mt-6 inline-flex items-start gap-2 text-left text-[13px] leading-[18px] text-muted [animation-delay:320ms]">
            <LockIcon className="mt-px shrink-0" />
            Your files are read in your browser. Emails and phone numbers never leave it.
          </p>
        </div>
      </div>
    </section>
  );
}
