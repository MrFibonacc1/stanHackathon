import type { Metadata } from "next";
import { Suspense } from "react";
import { RewardsView } from "@/components/invites/RewardsView";
import { AppShell } from "@/components/shell/AppShell";

export const metadata: Metadata = {
  title: "Rewards",
  description: "Invites you sent, who joined, and the referral rewards you have earned.",
};

export default function RewardsPage() {
  return (
    <AppShell active="rewards" title="Rewards">
      <Suspense fallback={null}>
        <RewardsView />
      </Suspense>
    </AppShell>
  );
}
