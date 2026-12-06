import { BrandCampaigns } from "@/components/landing/BrandCampaigns";
import { FinalCta, LandingFooter } from "@/components/landing/Closing";
import { Faces } from "@/components/landing/Faces";
import { FriendAway } from "@/components/landing/FriendAway";
import { Hero } from "@/components/landing/Hero";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { LandingNav } from "@/components/landing/LandingNav";
import { NicheTicker } from "@/components/landing/NicheTicker";
import { ViralSection } from "@/components/landing/ViralSection";
import { lpBody, lpHead } from "@/components/landing/fonts";
import "@/components/landing/landing.css";
import { SignedInRedirect } from "@/components/account/SignedInRedirect";

export default function Home() {
  return (
    // data-theme="light": the home page stays bright in both themes.
    <div data-theme="light" className={`weft-landing sc-home ${lpHead.variable} ${lpBody.variable} flex flex-1 flex-col`}>
      <SignedInRedirect />
      <LandingNav tone="sun" />
      <main className="flex flex-1 flex-col">
        <Hero />
        <NicheTicker />
        <HowItWorks />
        <FriendAway />
        <ViralSection />
        <BrandCampaigns />
        <Faces />
        <FinalCta />
      </main>
      <LandingFooter />
    </div>
  );
}
