import type { Metadata } from "next";
import { AppShell } from "@/components/shell";
import { AgentChat } from "@/components/agent";

export const metadata: Metadata = {
  title: "Ask Weft",
  description: "Describe who you want to meet. Weft searches your web, finds the path and the friend who can introduce you.",
};

export default function AskPage() {
  return (
    <AppShell active="ask" title="Ask Weft" fullBleed>
      <AgentChat variant="page" />
    </AppShell>
  );
}
