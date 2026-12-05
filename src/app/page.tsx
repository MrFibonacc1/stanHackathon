import { Hero } from "@/components/landing/Hero";
import { LandingNav } from "@/components/landing/LandingNav";
import {
  AnswersSection,
  CampaignsSection,
  ClosingSection,
  PrivacySection,
  StepsSection,
  WebsSection,
} from "@/components/landing/Sections";

export default function Home() {
  return (
    <>
      <LandingNav />
      <main className="flex flex-1 flex-col">
        <Hero />
        <StepsSection />
        <AnswersSection />
        <CampaignsSection />
        <WebsSection />
        <PrivacySection />
        <ClosingSection />
      </main>
    </>
  );
}
