import type { Metadata } from "next";
import "@/components/landing/preview/preview.css";
import { OptionGradient } from "@/components/landing/preview/OptionGradient";
import { Switcher } from "@/components/landing/preview/kit";

export const metadata: Metadata = { title: "Landing option 2: Soft gradient", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <>
      <OptionGradient />
      <Switcher current={2} />
    </>
  );
}
