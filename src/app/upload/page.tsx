import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { UploadFlow } from "@/components/upload/UploadFlow";

export const metadata: Metadata = {
  title: "Bring your people",
  description: "Add your LinkedIn and Instagram exports. They are read in your browser.",
};

type Search = Promise<{ invite?: string | string[] }>;

/** Reads ?invite=<code> (request data), so it renders inside Suspense. */
async function FlowWithInvite({ searchParams }: { searchParams: Search }) {
  const { invite } = await searchParams;
  const inviteCode = (Array.isArray(invite) ? invite[0] : invite)?.trim().slice(0, 64) || undefined;
  return <UploadFlow inviteCode={inviteCode} />;
}

export default function UploadPage({ searchParams }: { searchParams: Search }) {
  return (
    <AppShell active="upload" title="Add your data">
      <div className="mx-auto w-full max-w-[920px]">
        <header className="mb-10 mt-2 text-center md:mb-14 md:mt-6">
          <h1 className="display text-[36px] leading-[1.05] md:text-[56px]">Bring your people</h1>
          <p className="mx-auto mt-3 max-w-[480px] text-[16px] leading-6 text-muted md:text-[17px] md:leading-[26px]">
            Two files. About a minute once you have them. Read in this browser, never uploaded raw.
          </p>
        </header>
        <Suspense fallback={<UploadFlow />}>
          <FlowWithInvite searchParams={searchParams} />
        </Suspense>
      </div>
    </AppShell>
  );
}
