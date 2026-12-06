import type { Metadata } from "next";
import "@/components/landing/preview/preview.css";
import { OptionEditorial } from "@/components/landing/preview/OptionEditorial";
import { Switcher } from "@/components/landing/preview/kit";

export const metadata: Metadata = { title: "Landing option 3: Editorial", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <>
      <OptionEditorial />
      <Switcher current={3} />
    </>
  );
}
