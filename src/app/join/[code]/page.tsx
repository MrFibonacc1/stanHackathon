import type { Metadata } from "next";
import { Suspense } from "react";
import { JoinView } from "@/components/invites/JoinView";

export const metadata: Metadata = {
  title: "You are invited to Stan Campaigns",
  description: "A friend invited you to Stan Campaigns, the map of who you know.",
  robots: { index: false },
};

export default function JoinPage() {
  // The client view reads the route param, which is request data, so it renders inside Suspense.
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
      <JoinView />
    </Suspense>
  );
}
