import type { Metadata } from "next";
import { Landing } from "@/components/landing/Landing";

export const metadata: Metadata = {
  title: { absolute: "Stan Match: brand campaigns with a collaborator one friend away" },
  description: "Pick a brand campaign and get matched with a creator you can reach through someone you know. See what is trending, film it together, earn together.",
};

export default function Home() {
  return <Landing />;
}
