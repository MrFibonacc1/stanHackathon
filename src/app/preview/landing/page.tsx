import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { OPTIONS } from "@/components/landing/preview/content";

export const metadata: Metadata = { title: "Landing previews", robots: { index: false, follow: false } };

export default function PreviewIndex() {
  return (
    <main className="mx-auto w-full max-w-[760px] px-4 py-16 md:py-24">
      <p className="text-[14px] text-muted">Landing page directions</p>
      <h1 className="mt-2 text-[32px] font-semibold tracking-[-0.035em] md:text-[40px]">Pick a design</h1>
      <p className="mt-3 text-[16px] leading-[25px] text-muted">Four modern, clean takes on the same page. Each has a hero, how it works, live trending videos, one more section and a final call to action.</p>
      <ol className="mt-10 divide-y divide-border rounded-2xl border border-border">
        {OPTIONS.map((o) => (
          <li key={o.n}>
            <Link href={`/preview/landing/${o.n}`} className="flex items-center gap-4 px-5 py-5 transition-colors hover:bg-surface-2">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-2 text-[14px] font-medium">{o.n}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-medium">{o.name}</span>
                <span className="block text-[14px] leading-[21px] text-muted">{o.line}</span>
              </span>
              <ArrowRight size={18} className="shrink-0 text-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ol>
      <p className="mt-6 text-[13px] text-muted">The live home page is unchanged until you choose.</p>
    </main>
  );
}
