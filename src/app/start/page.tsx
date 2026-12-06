import type { Metadata } from "next";
import { EntryCards } from "@/components/landing/EntryChoice";
import { LandingNav } from "@/components/landing/LandingNav";
import { lpBody, lpHead } from "@/components/landing/fonts";
import "@/components/landing/landing.css";
import { SignedInRedirect } from "@/components/account/SignedInRedirect";

export const metadata: Metadata = {
  title: "Get started",
  description: "Choose how you use Stan Campaigns: as a creator or as a brand.",
};

export default function StartPage() {
  return (
    <div data-theme="light" className={`weft-landing ${lpHead.variable} ${lpBody.variable} flex min-h-dvh flex-1 flex-col`}>
      <SignedInRedirect />
      <LandingNav />
      <main className="mx-auto w-full max-w-[1000px] flex-1 px-4 pb-24 pt-12 md:px-10 md:pt-20">
        <h1 className="animate-rise text-center text-[36px] font-semibold leading-[40px] tracking-[-0.05em] md:text-[56px] md:leading-[60px]">
          How do you use Stan Campaigns?
        </h1>
        <p className="animate-rise mx-auto mt-4 max-w-[520px] text-center text-[16px] leading-[25px] text-[var(--lp-body)] [animation-delay:80ms]">
          Creators pick brand campaigns and get matched with a collaborator one friend away. Brands post campaigns.
        </p>
        <div className="animate-rise mt-10 [animation-delay:160ms] md:mt-14">
          <EntryCards />
        </div>
      </main>
    </div>
  );
}
