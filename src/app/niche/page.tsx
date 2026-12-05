import type { Metadata } from "next";
import { Suspense } from "react";
import { NicheView } from "@/components/niche/NicheView";
import { AppShell } from "@/components/shell/AppShell";

export const metadata: Metadata = {
  title: "Your niche",
  description: "See what you're known for as a creator, with the posts that show it, and correct it.",
};

export default function NichePage() {
  return (
    <AppShell active="niche" title="Your niche">
      <Suspense fallback={null}>
        <NicheView />
      </Suspense>
    </AppShell>
  );
}
