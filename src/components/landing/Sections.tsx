import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { ArrowRightIcon, CheckIcon } from "@/components/ui/icons";
import { LayerChips } from "./LayerChips";

function Section({
  id,
  eyebrow,
  title,
  lead,
  children,
}: {
  id: string;
  eyebrow: string;
  title: ReactNode;
  lead?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-title`} className="mx-auto w-full max-w-[1280px] px-4 py-12 md:px-6 md:py-[72px] lg:px-[72px]">
      <p className="num text-[12px] tracking-[0.08em] text-muted">{eyebrow}</p>
      <h2 id={`${id}-title`} className="font-display mt-4 max-w-[720px] text-[32px] leading-[36px] tracking-[-0.01em] md:text-[40px] md:leading-[44px]">
        {title}
      </h2>
      {lead && <p className="mt-4 max-w-[560px] text-[17px] leading-[26px] text-muted">{lead}</p>}
      <div className="mt-12">{children}</div>
    </section>
  );
}

/* ---------- three steps ---------- */

function StepArt({ kind }: { kind: 0 | 1 | 2 }) {
  const common = { width: "100%", height: 96, viewBox: "0 0 240 96", fill: "none", "aria-hidden": true } as const;
  if (kind === 0)
    return (
      <svg {...common}>
        <rect x="56" y="22" width="52" height="60" rx="6" stroke="var(--l-linkedin)" strokeWidth="1.5" />
        <path d="M66 40h32M66 50h32M66 60h20" stroke="var(--border)" strokeWidth="1.5" strokeLinecap="round" />
        <rect x="132" y="14" width="52" height="60" rx="6" stroke="var(--l-ig-followers)" strokeWidth="1.5" />
        <path d="M142 32h32M142 42h32M142 52h20" stroke="var(--border)" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  if (kind === 1)
    return (
      <svg {...common}>
        <g stroke="var(--border)" strokeWidth="1">
          <path d="M120 48 78 26M120 48 70 66M120 48l44-26M120 48l52 20M78 26 40 40M70 66 36 78M164 22l40 10M172 68l34 12M78 26l86-4" />
        </g>
        <g fill="var(--hop-2)">
          <circle cx="40" cy="40" r="2.5" />
          <circle cx="36" cy="78" r="2.5" />
          <circle cx="204" cy="32" r="2.5" />
          <circle cx="206" cy="80" r="2.5" />
        </g>
        <g fill="var(--hop-1)">
          <circle cx="78" cy="26" r="3.5" />
          <circle cx="70" cy="66" r="3.5" />
          <circle cx="164" cy="22" r="3.5" />
          <circle cx="172" cy="68" r="3.5" />
        </g>
        <circle cx="120" cy="48" r="9" stroke="var(--accent)" strokeWidth="1" />
        <circle cx="120" cy="48" r="4.5" fill="#fff" />
      </svg>
    );
  return (
    <svg {...common}>
      <g stroke="var(--border)" strokeWidth="1">
        <path d="M40 60 92 30M92 30l56 34M148 64l52-36M40 60l40 22M148 64l-28 22M92 30l44-14" />
      </g>
      <path d="M40 60 92 30l56 34 52-36" stroke="var(--accent)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <g fill="var(--hop-3)">
        <circle cx="80" cy="82" r="2.5" />
        <circle cx="120" cy="86" r="2.5" />
        <circle cx="136" cy="16" r="2.5" />
      </g>
      <circle cx="92" cy="30" r="3.5" fill="var(--hop-1)" />
      <circle cx="148" cy="64" r="3.5" fill="var(--hop-2)" />
      <circle cx="200" cy="28" r="4" fill="#fff" />
      <circle cx="40" cy="60" r="8" stroke="var(--accent)" strokeWidth="1" />
      <circle cx="40" cy="60" r="4" fill="#fff" />
    </svg>
  );
}

const STEPS = [
  { t: "Drop in your exports", d: "The files LinkedIn and Instagram already let you download. A .zip or the single files inside it." },
  { t: "Watch your web assemble", d: "You sit in the middle. People you know directly are brightest; each step further out is dimmer." },
  { t: "Find the thread to anyone", d: "Pick a person. We light up the chain of people between you, and who should make the intro." },
] as const;

export function StepsSection() {
  return (
    <Section id="steps" eyebrow="HOW IT WORKS" title={<>Three steps, about a <em>minute</em>.</>}>
      <ol className="grid gap-4 md:grid-cols-3">
        {STEPS.map((s, i) => (
          <li key={s.t} className="panel flex flex-col p-6">
            <span className="num text-[13px] text-muted">{String(i + 1).padStart(2, "0")}</span>
            <div className="my-6">
              <StepArt kind={i as 0 | 1 | 2} />
            </div>
            <h3 className="text-[17px] font-medium leading-[26px]">{s.t}</h3>
            <p className="mt-2 text-muted">{s.d}</p>
          </li>
        ))}
      </ol>
    </Section>
  );
}

/* ---------- what the web answers ---------- */

function AnswerCard({ q, a, children }: { q: string; a: string; children: ReactNode }) {
  return (
    <li className="panel flex flex-col p-6">
      <h3 className="font-display text-[26px] leading-[30px]">{q}</h3>
      <p className="mt-2 text-muted">{a}</p>
      <div className="mt-6 flex-1 rounded-[6px] border border-border bg-bg p-4" role="img" aria-label={`Example: ${a}`}>
        {children}
      </div>
    </li>
  );
}

function PathRow({ name, why, tone, last }: { name: string; why?: string; tone: string; last?: boolean }) {
  return (
    <div className="relative flex gap-3 pb-4 last:pb-0">
      {!last && <span aria-hidden className="absolute bottom-0 left-[5px] top-3 w-0.5 bg-accent" />}
      <span aria-hidden className="relative mt-[5px] size-3 shrink-0 rounded-full border-2 border-bg" style={{ background: tone, boxShadow: "0 0 0 1px var(--accent)" }} />
      <span className="min-w-0">
        <span className="block text-[13px] font-medium leading-[18px]">{name}</span>
        {why && <span className="block text-[13px] leading-[18px] text-muted">{why}</span>}
      </span>
    </div>
  );
}

const NICHE_ROWS = [
  { label: "Fintech", c: [12, 140, 610] },
  { label: "Design", c: [31, 96, 402] },
  { label: "Creators", c: [4, 58, 377] },
] as const;

const WEB_ROWS = [
  { name: "LinkedIn", token: "var(--l-linkedin)", hops: "3" },
  { name: "Instagram", token: "var(--l-ig-following)", hops: "2" },
  { name: "Shared school", token: "var(--l-school)", hops: "2" },
  { name: "Shared company", token: "var(--l-company)", hops: "–" },
] as const;

export function AnswersSection() {
  return (
    <Section
      id="answers"
      eyebrow="WHAT YOUR WEB ANSWERS"
      title={<>Three questions a contact list <em>cannot</em> answer.</>}
      lead="The numbers below are examples. Yours come from your own files."
    >
      <ul className="grid gap-4 lg:grid-cols-3">
        <AnswerCard q="Who can introduce me?" a="The warmest chain of people between you and anyone, and who to ask first.">
          <div className="mb-4 flex items-baseline gap-2">
            <span className="num text-[32px] leading-none">2</span>
            <span className="text-[13px] text-muted">steps away</span>
          </div>
          <PathRow name="You" tone="#fff" />
          <PathRow name="Ali Raza" why="LinkedIn connection since 2023" tone="var(--hop-1)" />
          <PathRow name="Sara Khan" why="worked with Ali at the same company" tone="var(--hop-2)" last />
          <p className="num mt-4 border-t border-border pt-3 text-[12px] text-muted">You → Ali → Sara</p>
        </AnswerCard>

        <AnswerCard q="How close am I to a niche?" a="How many people in a field sit one, two or three steps from you, and who opens the door.">
          <div className="num mb-2 grid grid-cols-[1fr_repeat(3,48px)] gap-2 text-right text-[11px] text-muted">
            <span />
            <span>1st</span>
            <span>2nd</span>
            <span>3rd</span>
          </div>
          {NICHE_ROWS.map((r) => (
            <div key={r.label} className="grid grid-cols-[1fr_repeat(3,48px)] items-center gap-2 border-t border-border py-2 text-right">
              <span className="text-left text-[13px]">{r.label}</span>
              <span className="num text-[13px] text-hop-1">{r.c[0]}</span>
              <span className="num text-[13px] text-hop-2">{r.c[1]}</span>
              <span className="num text-[13px] text-muted">{r.c[2]}</span>
            </div>
          ))}
          <p className="mt-3 border-t border-border pt-3 text-[13px] leading-[18px] text-muted">
            Sara opens <span className="num text-text">41</span> people in Fintech for you.
          </p>
        </AnswerCard>

        <AnswerCard q="Which web gets me there?" a="The same person can be far on LinkedIn and close through a school. Switch webs and compare.">
          <p className="mb-2 text-[13px] text-muted">Steps to Sara Khan, by web</p>
          {WEB_ROWS.map((w) => (
            <div key={w.name} className="flex items-center gap-3 border-t border-border py-2">
              <span aria-hidden className="h-0.5 w-5 rounded-full" style={{ background: w.token }} />
              <span className="flex-1 text-[13px]">{w.name}</span>
              <span className="num text-[15px]">{w.hops}</span>
            </div>
          ))}
          <p className="mt-3 border-t border-border pt-3 text-[13px] leading-[18px] text-muted">A dash means no link in that web.</p>
        </AnswerCard>
      </ul>
    </Section>
  );
}

/* ---------- campaigns ---------- */

const CAMPAIGN_STEPS = [
  { t: "A brand posts a campaign", d: "A brief, a reward per video, and a bonus for pairs who met through a friend." },
  { t: "We find your collaborator", d: "Someone who fits the brief and is exactly one friend away. Never a stranger, never a guess." },
  { t: "Your friend makes the intro", d: "We name the friend, draft the message for them to forward, and hand you both a script." },
] as const;

export function CampaignsSection() {
  return (
    <Section
      id="campaigns"
      eyebrow="CAMPAIGNS"
      title={<>Your web gets you paid work, <em>through</em> a friend.</>}
      lead="Brands post content campaigns. Weft matches you with the right person to make one with, and the friend you share makes the introduction."
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <ol className="flex flex-col">
          {CAMPAIGN_STEPS.map((s, i) => (
            <li key={s.t} className="flex gap-4 border-t border-border py-5 last:border-b">
              <span className="num pt-[3px] text-[13px] text-muted">{String(i + 1).padStart(2, "0")}</span>
              <div>
                <h3 className="text-[17px] font-medium leading-[26px]">{s.t}</h3>
                <p className="mt-1 text-muted">{s.d}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="panel flex flex-col p-6" role="img" aria-label="Example match: Minh Lee, a product designer, one friend away through Priya Nair, for a design tool campaign paying 250 dollars per video plus an 80 dollar intro bonus.">
          <div className="flex items-center justify-between gap-3">
            <span className="label-caps">Example match</span>
            <span className="inline-flex h-7 items-center gap-2 rounded-[6px] border border-border px-2.5 text-[12px] leading-none">
              <span aria-hidden className="size-2 rounded-full bg-l-field" />
              Design
            </span>
          </div>
          <p className="font-display mt-4 text-[26px] leading-[30px]">Redesign it in one take</p>
          <p className="mt-1 text-[13px] leading-[18px] text-muted">A design tool campaign. The numbers here are an example.</p>

          <div className="mt-6 rounded-[6px] border border-border bg-bg p-4">
            <PathRow name="You" tone="#fff" />
            <PathRow name="Priya Nair" why="your friend, connected since 2025" tone="var(--hop-1)" />
            <PathRow name="Minh Lee" why="product designer, knows Priya" tone="var(--hop-2)" last />
            <p className="num mt-4 border-t border-border pt-3 text-[12px] text-muted">You → Priya → Minh</p>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-4 border-t border-border pt-4">
            <div>
              <div className="label-caps">Reward</div>
              <div className="num mt-1 text-[20px] leading-[26px]">$250</div>
              <div className="text-[13px] leading-[18px] text-muted">per approved video</div>
            </div>
            <div>
              <div className="label-caps">Intro bonus</div>
              <div className="num mt-1 text-[20px] leading-[26px]">+$80</div>
              <div className="text-[13px] leading-[18px] text-muted">because a friend introduced you</div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
        <ButtonLink href="/campaigns" variant="ghost" size="lg">
          Browse campaigns <ArrowRightIcon />
        </ButtonLink>
        <p className="text-[13px] leading-[18px] text-muted">Open with the demo web. No upload needed to look around.</p>
      </div>
    </Section>
  );
}

/* ---------- six webs ---------- */

export function WebsSection() {
  return (
    <Section
      id="webs"
      eyebrow="SIX WEBS"
      title={<>Same people, different <em>threads</em>.</>}
      lead="Each kind of link has its own colour. Brightness always means how close someone is to you."
    >
      <LayerChips />
    </Section>
  );
}

/* ---------- privacy ---------- */

const PRIVACY = [
  { t: "Your files are read on your device.", d: "The export is opened in this browser tab. The raw file never reaches our server." },
  { t: "Emails and phone numbers never leave it.", d: "Birth dates, addresses and messages are dropped the same way, before anything is sent." },
  { t: "We keep what is already public.", d: "Names, companies, job titles and profile links or usernames. That is what the web is built from." },
  { t: "Your contacts join a shared web.", d: "Other members can see those public details and how people link. You agree to this before sending anything." },
  { t: "You can delete it.", d: "Remove your data and everyone only you brought in disappears with it." },
  { t: "No scraping, no messages sent for you.", d: "We only use the files you choose to give us." },
] as const;

export function PrivacySection() {
  return (
    <Section id="privacy" eyebrow="PRIVACY" title={<>What we take, in <em>plain</em> words.</>}>
      <ul className="grid gap-x-12 gap-y-8 md:grid-cols-2">
        {PRIVACY.map((p) => (
          <li key={p.t} className="flex gap-4 border-t border-border pt-4">
            <CheckIcon className="mt-[3px] shrink-0 text-muted" />
            <div>
              <h3 className="text-[15px] font-medium leading-[22px]">{p.t}</h3>
              <p className="mt-1 text-muted">{p.d}</p>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/* ---------- closing ---------- */

export function ClosingSection() {
  return (
    <>
      <section aria-labelledby="cta-title" className="mx-auto w-full max-w-[1280px] px-4 py-[72px] text-center md:px-6 md:py-[120px]">
        <h2 id="cta-title" className="font-display mx-auto max-w-[640px] text-[40px] leading-[44px] tracking-[-0.015em] md:text-[56px] md:leading-[60px]">
          See who is one <em>introduction</em> away.
        </h2>
        <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
          <ButtonLink href="/upload" size="lg">
            Build your web <ArrowRightIcon />
          </ButtonLink>
          <ButtonLink href="/explore?demo=1" variant="ghost" size="lg">
            Explore the demo web
          </ButtonLink>
        </div>
      </section>
      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-2 px-4 py-6 text-[13px] leading-[18px] text-muted md:flex-row md:items-center md:justify-between md:px-6 lg:px-[72px]">
          <span className="font-display text-[18px] text-text">Weft</span>
          <span>Files are read in your browser. Emails and phone numbers never leave your device.</span>
          <span>Built at a hackathon, December 2026.</span>
        </div>
      </footer>
    </>
  );
}
