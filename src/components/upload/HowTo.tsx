import { Stepper, type Step } from "@/components/ui/Stepper";
import { CircleHelp } from "lucide-react";
import { ChevronDownIcon } from "@/components/ui/icons";

const B = ({ children }: { children: React.ReactNode }) => <strong className="font-medium text-text">{children}</strong>;

const LINKEDIN: Step[] = [
  {
    title: <>On a computer, open LinkedIn and click <B>Me</B> (your photo, top bar), then <B>Settings &amp; Privacy</B>.</>,
    detail: "This is not offered in the phone app.",
  },
  { title: <>Go to <B>Data privacy</B>, then <B>Get a copy of your data</B>.</> },
  {
    title: <>Choose &ldquo;Want something in particular?&rdquo; and tick <B>Connections</B>.</>,
    detail: "Optional, for a richer web: also tick Profile, Positions, Education and Skills.",
  },
  {
    title: <>Optional, for more accurate closeness: request the <B>full archive</B> instead.</>,
    detail:
      "It adds messages.csv, Endorsement_Received_Info.csv, Endorsement_Given_Info.csv, Recommendations_Received.csv, Recommendations_Given.csv and Invitations.csv. We only count them, in your browser. Message text never leaves your device. The full archive can take up to 24 hours.",
  },
  {
    title: <>Press <B>Request archive</B>. Refresh the page after about 10 minutes, then <B>Download archive</B>.</>,
    detail: "LinkedIn also emails a link. It can take up to 24 hours, and the link works for 72 hours.",
  },
  { title: <>Drop the <B>.zip</B> here as it is. No need to unzip.</> },
];

const INSTAGRAM: Step[] = [
  {
    title: <>In the app: <B>Profile</B>, the menu (three lines), then <B>Accounts Center</B>.</>,
  },
  {
    title: <>Open <B>Your information and permissions</B>, then <B>Export your information</B>.</>,
    detail: "Some accounts still call it “Download your information”.",
  },
  { title: <>Tap <B>Create export</B>, pick your Instagram profile, then <B>Export to device</B>.</> },
  {
    title: <>Under <B>Customize information</B>, clear everything and tick <B>Followers and following</B>.</>,
    detail:
      "Optional, for a fuller web: also tick Messages, Likes, Comments, Story interactions and Ads information. We only count them per account, in your browser. DM text never leaves your device, and group chats are skipped.",
  },
  {
    title: <>Set <B>Date range: All time</B> and <B>Format: JSON</B>.</>,
    detail: "The defaults are “Last year” and HTML. Last year cuts your list short, and HTML loses the dates.",
  },
  {
    title: <>Tap <B>Start export</B>. Download the <B>.zip</B> when Instagram tells you it is ready.</>,
    detail: "Usually minutes to an hour, sometimes much longer. The link works for 4 days.",
  },
];

export function HowTo({ platform, color }: { platform: "linkedin" | "instagram"; color: string }) {
  const steps = platform === "linkedin" ? LINKEDIN : INSTAGRAM;
  const wait = platform === "linkedin" ? "about 10 minutes" : "minutes to an hour";
  return (
    <details className="group rounded-lg border border-border bg-surface transition-colors duration-[160ms] open:shadow-sm">
      <summary className="flex min-h-12 items-center gap-3 rounded-lg px-4 py-3 text-[14px] font-medium leading-5 transition-colors duration-[160ms] hover:bg-surface-2 group-open:rounded-b-none group-open:hover:bg-transparent">
        <CircleHelp size={17} strokeWidth={1.75} className="shrink-0 text-muted" aria-hidden />
        <span className="min-w-0 flex-1">
          How to get your {platform === "linkedin" ? "LinkedIn" : "Instagram"} file
          <span className="ml-1.5 font-normal text-muted">· {wait}</span>
        </span>
        <ChevronDownIcon className="shrink-0 text-muted transition-transform duration-[160ms] group-open:rotate-180" />
      </summary>
      <div className="border-t border-border px-4 pb-5 pt-4">
        <Stepper steps={steps} color={color} />
      </div>
    </details>
  );
}
