import { Plus } from "lucide-react";
import { Container, Eyebrow, Heading } from "./parts";

const QA = [
  {
    q: "Where does my data go?",
    a: "Your exports are read in your browser. Only names, public handles, companies, schools and interaction counts are sent to build your web. Emails, phone numbers and message text never leave your device.",
  },
  {
    q: "Do I need both LinkedIn and Instagram?",
    a: "No. One is enough to start. Adding both lets Stan Campaigns line up the people you know from work with the people you follow, which usually reveals far more paths.",
  },
  {
    q: "How are paths found?",
    a: "Stan Campaigns links you, your friends and their friends, then weighs each tie by real signals like messages, endorsements, shared schools and employers. The warmest path is the one with the strongest ties, not just the fewest steps.",
  },
  {
    q: "How do campaigns pay?",
    a: "Each campaign lists its reward per approved video. When you make it with a collaborator a mutual friend introduced, the brand adds the intro bonus shown on the card.",
  },
  {
    q: "Can I delete my data?",
    a: "Yes. Every upload comes with a delete link. Use it and your data is removed from the web straight away.",
  },
  {
    q: "Is Stan Campaigns free?",
    a: "Yes. Building your web, asking for paths and browsing campaigns cost nothing.",
  },
];

export function Faq() {
  return (
    <Container id="faq" label="faq-title" className="mt-36 md:mt-44">
      <Eyebrow>FAQ</Eyebrow>
      <Heading id="faq-title" className="mt-3" muted="Here's what to know.">
        Before your first intro.
      </Heading>
      <div className="mt-10 grid items-start gap-3 md:grid-cols-2">
        {QA.map(({ q, a }) => (
          <details key={q} className="group rounded-[16px] border border-[var(--lp-hair)] bg-[var(--lp-window)] open:bg-[var(--lp-card)]">
            <summary className="flex min-h-[64px] items-center gap-4 px-5 text-[15px] font-medium">
              <span className="flex-1">{q}</span>
              <Plus
                size={16}
                strokeWidth={1.75}
                aria-hidden
                className="shrink-0 text-[var(--lp-muted)] transition-transform duration-200 group-open:rotate-45"
              />
            </summary>
            <p className="-mt-1 px-5 pb-5 text-[14.5px] leading-[23px] text-[var(--lp-body)]">{a}</p>
          </details>
        ))}
      </div>
    </Container>
  );
}
