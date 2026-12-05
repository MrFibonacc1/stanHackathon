import { Hero } from "@/components/landing/Hero";
import { LandingNav } from "@/components/landing/LandingNav";
import {
  AnswersSection,
  CampaignsSection,
  ClosingSection,
  PeopleSection,
  PrivacySection,
  StepsSection,
} from "@/components/landing/Sections";

export default function Home() {
  return (
    <>
      <LandingNav />
      <main className="flex flex-1 flex-col">
        <Hero />
        <StepsSection />
        <AnswersSection />
        <PeopleSection />
        <CampaignsSection />
        <PrivacySection />
        <ClosingSection />
      </main>
    </>
  );
}
