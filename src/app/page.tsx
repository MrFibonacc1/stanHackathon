import type { Metadata } from "next";
import { FinalCta, LandingFooter } from "@/components/landing/Closing";
import { ForBrands } from "@/components/landing/ForBrands";
import { Hero } from "@/components/landing/Hero";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { LandingNav } from "@/components/landing/LandingNav";
import { Testimonials } from "@/components/landing/Testimonials";
import { lpBody, lpHead } from "@/components/landing/fonts";
import "@/components/landing/landing.css";
import { SignedInRedirect } from "@/components/account/SignedInRedirect";

export const metadata: Metadata = {
  title: { absolute: "Stan Campaigns: brand campaigns with a collaborator one friend away" },
  description: "Pick a brand campaign and get matched with a creator you can reach through someone you know. See what is trending, film it together, earn together.",
};

export default function Home() {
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
