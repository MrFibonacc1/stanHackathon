import type { Metadata } from "next";
import "@/components/landing/preview/preview.css";
import { OptionClean } from "@/components/landing/preview/OptionClean";
import { Switcher } from "@/components/landing/preview/kit";

export const metadata: Metadata = { title: "Landing option 1: Clean light", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <>
      <OptionClean />
      <Switcher current={1} />
    </>
  );
}
