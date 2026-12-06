import { FinalCta, LandingFooter } from "./Closing";
import { ForBrands } from "./ForBrands";
import { Hero } from "./Hero";
import { HowItWorks } from "./HowItWorks";
import { LandingNav } from "./LandingNav";
import { Testimonials } from "./Testimonials";
import { lpBody, lpHead } from "./fonts";
import "./landing.css";
import { SignedInRedirect } from "@/components/account/SignedInRedirect";

/** The home page. Sign in and create account open over it (see AuthOverlay). */
export function Landing() {
  return (
    <div data-theme="light" className={`weft-landing ${lpHead.variable} ${lpBody.variable} flex flex-1 flex-col`}>
      <SignedInRedirect />
      <LandingNav />
      <main className="flex flex-1 flex-col overflow-x-clip">
        <Hero />
        <Testimonials />
        <HowItWorks />
        <ForBrands />
        <FinalCta />
      </main>
      <LandingFooter />
    </div>
  );
}
