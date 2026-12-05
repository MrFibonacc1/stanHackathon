import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon } from "@/components/ui/icons";
import { UploadFlow } from "@/components/upload/UploadFlow";

export const metadata: Metadata = {
  title: "Bring your people",
  description: "Add your LinkedIn and Instagram exports. They are read in your browser.",
};

export default function UploadPage() {
  return (
    <main className="mx-auto w-full max-w-[960px] flex-1 px-4 pb-12 pt-6 md:px-6 md:pb-[72px] md:pt-8">
      <div className="flex items-center justify-between">
        <Link href="/" className="inline-flex min-h-10 items-center gap-2 text-[13px] text-muted transition-colors duration-[160ms] hover:text-text">
          <ArrowLeftIcon /> Back
        </Link>
        <Link href="/" className="font-display text-[22px] leading-none" aria-label="Weft, home">
          Weft
        </Link>
      </div>
      <header className="mb-12 mt-12">
        <h1 className="font-display text-[40px] leading-[44px] tracking-[-0.01em]">
          Bring your <em>people</em>
        </h1>
        <p className="mt-3 text-[17px] leading-[26px] text-muted">Two files. About a minute once you have them.</p>
      </header>
      <UploadFlow />
    </main>
  );
}
