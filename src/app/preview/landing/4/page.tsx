import type { Metadata } from "next";
import "@/components/landing/preview/preview.css";
import { OptionDark } from "@/components/landing/preview/OptionDark";
import { Switcher } from "@/components/landing/preview/kit";

export const metadata: Metadata = { title: "Landing option 4: Dark premium", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <>
      <OptionDark />
      <Switcher current={4} />
    </>
  );
}
