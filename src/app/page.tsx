import { CampaignsShowcase } from "@/components/landing/CampaignsShowcase";
import { FinalCta, LandingFooter } from "@/components/landing/Closing";
import { Faq } from "@/components/landing/Faq";
import { Hero } from "@/components/landing/Hero";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { LandingNav } from "@/components/landing/LandingNav";
import { Testimonials } from "@/components/landing/Testimonials";
import { YoursSection } from "@/components/landing/YoursSection";
import { lpBody, lpHead } from "@/components/landing/fonts";
import "@/components/landing/landing.css";
import { SignedInRedirect } from "@/components/account/SignedInRedirect";

export default function Home() {
  return (
    <div className={`weft-landing ${lpHead.variable} ${lpBody.variable} flex flex-1 flex-col`}>
      <SignedInRedirect />
      <LandingNav />
      <main className="flex flex-1 flex-col">
        <Hero />
        <Testimonials />
        <HowItWorks />
        <YoursSection />
        <CampaignsShowcase />
        <Faq />
        <FinalCta />
      </main>
      <LandingFooter />
    </div>
  );
}
