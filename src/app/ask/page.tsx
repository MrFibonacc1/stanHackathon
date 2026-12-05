import type { Metadata } from "next";
import { AppShell } from "@/components/shell";
import { AgentChat } from "@/components/agent";

export const metadata: Metadata = {
  title: "Ask Stan",
  description: "Describe who you want to meet. Stan Campaigns searches your web, finds the path and the friend who can introduce you.",
};

export default function AskPage() {
  return (
    <AppShell active="ask" title="Ask Stan" fullBleed>
      <AgentChat variant="page" />
    </AppShell>
  );
}
