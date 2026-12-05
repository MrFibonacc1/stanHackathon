import { ArrowRight, Check, Megaphone, Users } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { Wordmark } from "@/components/shell/Wordmark";

function Section({
  id,
  eyebrow,
  title,
  lead,
  center = false,
  children,
}: {
  id: string;
  eyebrow: string;
  title: ReactNode;
  lead?: ReactNode;
  center?: boolean;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="mx-auto w-full max-w-[1200px] scroll-mt-20 px-4 py-16 md:px-6 md:py-24">
      <div className={center ? "mx-auto max-w-[680px] text-center" : "max-w-[680px]"}>
        <p className="text-[13px] font-medium text-muted">{eyebrow}</p>
        <h2 id={`${id}-title`} className="display mt-3 text-[30px] leading-[1.1] md:text-[40px]">
          {title}
        </h2>
        {lead && <p className="mt-4 text-[17px] leading-[26px] text-muted">{lead}</p>}
      </div>
      <div className="mt-10 md:mt-12">{children}</div>
    </section>
  );
}

const card = "rounded-lg border border-border bg-surface shadow-sm";
const well = "rounded-md bg-surface-2 p-4";

/* ---------- how it works ---------- */

function StepArt({ kind }: { kind: 0 | 1 | 2 }) {
  const common = { width: "100%", height: 112, viewBox: "0 0 240 112", fill: "none", "aria-hidden": true } as const;
  if (kind === 0)
    return (
      <svg {...common}>
        <rect x="60" y="28" width="52" height="62" rx="9" style={{ stroke: "var(--border-strong)", fill: "var(--surface)" }} strokeWidth="1.5" />
        <rect x="70" y="40" width="14" height="14" rx="4" style={{ fill: "var(--l-linkedin)" }} />
        <path d="M70 64h32M70 74h22" style={{ stroke: "var(--border-strong)" }} strokeWidth="1.5" strokeLinecap="round" />
        <rect x="128" y="20" width="52" height="62" rx="9" style={{ stroke: "var(--border-strong)", fill: "var(--surface)" }} strokeWidth="1.5" />
        <rect x="138" y="32" width="14" height="14" rx="5" style={{ fill: "var(--l-ig-followers)" }} />
        <path d="M138 56h32M138 66h22" style={{ stroke: "var(--border-strong)" }} strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  if (kind === 1)
    return (
      <svg {...common}>
        <g style={{ stroke: "var(--border-strong)" }} strokeWidth="1">
          <path d="M120 56 78 32M120 56 70 76M120 56l44-28M120 56l52 22M78 32 40 46M70 76 36 90M164 28l40 10M172 78l34 12M78 32l86-4" />
        </g>
        <g style={{ fill: "var(--hop-2)" }}>
          <circle cx="40" cy="46" r="3" />
          <circle cx="36" cy="90" r="3" />
          <circle cx="204" cy="38" r="3" />
          <circle cx="206" cy="90" r="3" />
        </g>
        <g style={{ fill: "var(--hop-1)" }}>
          <circle cx="78" cy="32" r="4.5" />
          <circle cx="70" cy="76" r="4.5" />
          <circle cx="164" cy="28" r="4.5" />
          <circle cx="172" cy="78" r="4.5" />
        </g>
        <circle cx="120" cy="56" r="11" style={{ stroke: "var(--accent)" }} strokeWidth="1.25" />
        <circle cx="120" cy="56" r="5.5" style={{ fill: "var(--accent)" }} />
      </svg>
    );
  return (
    <svg {...common}>
      <g style={{ stroke: "var(--border-strong)" }} strokeWidth="1">
        <path d="M40 70 92 38M92 38l56 36M148 74l52-40M40 70l40 26M148 74l-28 24M92 38l44-16" />
      </g>
      <path d="M40 70 92 38l56 36 52-40" style={{ stroke: "var(--accent)" }} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <g style={{ fill: "var(--hop-3)" }}>
        <circle cx="80" cy="96" r="3" />
        <circle cx="120" cy="98" r="3" />
        <circle cx="136" cy="22" r="3" />
      </g>
      <circle cx="92" cy="38" r="4.5" style={{ fill: "var(--hop-1)" }} />
      <circle cx="148" cy="74" r="4.5" style={{ fill: "var(--hop-2)" }} />
      <circle cx="200" cy="34" r="5" style={{ fill: "var(--text)" }} />
      <circle cx="40" cy="70" r="10" style={{ stroke: "var(--accent)" }} strokeWidth="1.25" />
      <circle cx="40" cy="70" r="5" style={{ fill: "var(--accent)" }} />
    </svg>
  );
}

const STEPS = [
  { t: "Drop in your exports", d: "The files LinkedIn and Instagram already let you download. A .zip, or the single files inside it." },
  { t: "Watch your web assemble", d: "You sit in the middle. People you know directly are closest; each step out is one more friend away." },
  { t: "Find the thread to anyone", d: "Pick a person. We light up the chain between you, and who should make the intro." },
] as const;

export function StepsSection() {
  return (
    <Section id="how" eyebrow="How it works" title="Three steps, about a minute.">
      <ol className="grid gap-4 md:grid-cols-3">
        {STEPS.map((s, i) => (
          <li key={s.t} className={`${card} flex flex-col p-2`}>
            <div className="rounded-md bg-surface-2 px-4 py-5">
              <StepArt kind={i as 0 | 1 | 2} />
            </div>
            <div className="px-4 pb-4 pt-5">
              <span className="num text-[12px] text-faint">{String(i + 1).padStart(2, "0")}</span>
              <h3 className="mt-1 text-[17px] font-semibold leading-6 tracking-[-0.01em]">{s.t}</h3>
              <p className="mt-1.5 text-[15px] leading-[23px] text-muted">{s.d}</p>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}

/* ---------- what the web answers ---------- */

function AnswerCard({ q, a, children }: { q: string; a: string; children: ReactNode }) {
  return (
    <li className={`${card} flex flex-col p-6`}>
      <h3 className="text-[20px] font-semibold leading-7 tracking-[-0.02em]">{q}</h3>
      <p className="mt-1.5 text-[15px] leading-[23px] text-muted">{a}</p>
      <div className={`${well} mt-6 flex-1`} role="img" aria-label={`Example: ${a}`}>
        {children}
      </div>
    </li>
  );
}

function PathRow({ name, why, tone, last }: { name: string; why?: string; tone: string; last?: boolean }) {
  return (
    <div className="relative flex gap-3 pb-4 last:pb-0">
      {!last && <span aria-hidden className="absolute bottom-0 left-[5px] top-3.5 w-0.5 rounded-full bg-accent" />}
      <span
        aria-hidden
        className="relative mt-[4px] size-3 shrink-0 rounded-full"
        style={{ background: tone, boxShadow: "0 0 0 2px var(--surface-2), 0 0 0 3px var(--accent)" }}
      />
      <span className="min-w-0">
        <span className="block text-[14px] font-medium leading-5">{name}</span>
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
      eyebrow="What your web answers"
      title="Three questions a contact list cannot answer."
      lead="The numbers below are examples. Yours come from your own files."
    >
      <ul className="grid gap-4 lg:grid-cols-3">
        <AnswerCard q="Who can introduce me?" a="The warmest chain of people between you and anyone, and who to ask first.">
          <div className="mb-4 flex items-baseline gap-2">
            <span className="num text-[28px] leading-none">2</span>
            <span className="text-[13px] text-muted">steps away</span>
          </div>
          <PathRow name="You" tone="var(--accent)" />
          <PathRow name="Ali Raza" why="LinkedIn connection since 2023" tone="var(--hop-1)" />
          <PathRow name="Sara Khan" why="worked with Ali at the same company" tone="var(--hop-2)" last />
        </AnswerCard>

        <AnswerCard q="How close am I to a niche?" a="How many people in a field sit one, two or three steps away, and who opens the door.">
          <div className="num mb-1 grid grid-cols-[1fr_repeat(3,44px)] gap-2 text-right text-[11px] text-muted">
            <span />
            <span>1st</span>
            <span>2nd</span>
            <span>3rd</span>
          </div>
          {NICHE_ROWS.map((r) => (
            <div key={r.label} className="grid grid-cols-[1fr_repeat(3,44px)] items-center gap-2 border-t border-border py-2.5 text-right">
              <span className="text-left text-[14px]">{r.label}</span>
              <span className="num text-[13px] text-hop-1">{r.c[0]}</span>
              <span className="num text-[13px] text-hop-2">{r.c[1]}</span>
              <span className="num text-[13px] text-hop-3">{r.c[2]}</span>
            </div>
          ))}
          <p className="mt-2 border-t border-border pt-3 text-[13px] leading-[18px] text-muted">
            Sara opens <span className="num text-text">41</span> people in Fintech for you.
          </p>
        </AnswerCard>

        <AnswerCard q="Which web gets me there?" a="The same person can be far on LinkedIn and close through a school. Switch webs and compare.">
          <p className="mb-1 text-[13px] text-muted">Steps to Sara Khan, by web</p>
          {WEB_ROWS.map((w) => (
            <div key={w.name} className="flex items-center gap-3 border-t border-border py-2.5 first-of-type:border-t-0">
              <span aria-hidden className="size-2 rounded-full" style={{ background: w.token }} />
              <span className="flex-1 text-[14px]">{w.name}</span>
              <span className="num text-[14px]">{w.hops}</span>
            </div>
          ))}
          <p className="mt-2 border-t border-border pt-3 text-[13px] leading-[18px] text-muted">A dash means no link in that web.</p>
        </AnswerCard>
      </ul>
    </Section>
  );
}

/* ---------- people to meet ---------- */

const PEOPLE = [
  { name: "Minh Lee", role: "Product designer, design tools", via: "Priya Nair", why: "Design · follows 3 of your friends" },
  { name: "Ama Owusu", role: "Founder, fintech for creators", via: "Ali Raza", why: "Fintech · same school as you" },
  { name: "Leo Park", role: "Video editor, 120k followers", via: "Sara Khan", why: "Creators · you both like his work" },
] as const;

export function PeopleSection() {
  return (
    <Section
      id="people"
      eyebrow="People to meet"
      title="The right people, one friend away."
      lead="Weft ranks people you do not know yet by how warm the path is and what you share, and names the friend who can introduce you."
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <ul className={`${card} divide-y divide-border p-2`} role="img" aria-label="Example list of three people to meet, each with the friend who can introduce you.">
          {PEOPLE.map((p, i) => (
            <li key={p.name} className="flex items-center gap-3 px-3 py-4 sm:gap-4">
              <Avatar name={p.name} size={40} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold leading-5">{p.name}</p>
                <p className="truncate text-[13px] leading-[18px] text-muted">{p.role}</p>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted">
                  <Badge tone="accent" className="h-5 px-2 text-[11px]">via {p.via}</Badge>
                  <span className="truncate">{p.why}</span>
                </p>
              </div>
              <span
                className={`hidden h-8 shrink-0 items-center rounded-pill border px-3 text-[13px] font-medium sm:inline-flex ${
                  i === 0 ? "border-primary bg-primary text-primary-ink" : "border-border bg-surface text-text"
                }`}
              >
                Ask for intro
              </span>
            </li>
          ))}
        </ul>
        <div className={`${card} flex flex-col justify-between gap-8 p-6`}>
          <div>
            <span className="grid size-10 place-items-center rounded-md bg-surface-2 text-text">
              <Users size={20} strokeWidth={1.75} aria-hidden />
            </span>
            <h3 className="mt-5 text-[20px] font-semibold leading-7 tracking-[-0.02em]">Never a cold message.</h3>
            <p className="mt-1.5 text-[15px] leading-[23px] text-muted">
              Every suggestion comes with the chain of people behind it and a draft your friend can forward in one tap.
            </p>
          </div>
          <ButtonLink href="/matches" variant="secondary" className="self-start">
            See people to meet <ArrowRight size={16} strokeWidth={2} aria-hidden />
          </ButtonLink>
        </div>
      </div>
    </Section>
  );
}

/* ---------- campaigns ---------- */

const CAMPAIGN_STEPS = [
  { t: "A brand posts a campaign", d: "A brief, a reward per video, and a bonus for pairs who met through a friend." },
  { t: "We find your collaborator", d: "Someone who fits the brief and is exactly one friend away. Never a stranger." },
  { t: "Your friend makes the intro", d: "We name the friend, draft the message for them to forward, and hand you both a script." },
] as const;

export function CampaignsSection() {
  return (
    <Section
      id="campaigns"
      eyebrow="Campaigns"
      title="Your web gets you paid work, through a friend."
      lead="Brands post content campaigns. Weft matches you with the right person to make one with, and the friend you share makes the introduction."
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="flex flex-col">
          <ol className="flex flex-col">
            {CAMPAIGN_STEPS.map((s, i) => (
              <li key={s.t} className="flex gap-4 border-t border-border py-5 last:border-b">
                <span className="num grid size-7 shrink-0 place-items-center rounded-full bg-surface-2 text-[12px] text-muted">{i + 1}</span>
                <div>
                  <h3 className="text-[16px] font-semibold leading-6 tracking-[-0.01em]">{s.t}</h3>
                  <p className="mt-1 text-[15px] leading-[23px] text-muted">{s.d}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-6 flex flex-col items-start gap-3">
            <ButtonLink href="/campaigns" variant="secondary">
              Browse campaigns <ArrowRight size={16} strokeWidth={2} aria-hidden />
            </ButtonLink>
            <p className="text-[13px] leading-[18px] text-muted">Opens with the demo web. No upload needed to look around.</p>
          </div>
        </div>

        <div
          className={`${card} flex flex-col p-6`}
          role="img"
          aria-label="Example match: Minh Lee, a product designer, one friend away through Priya Nair, for a design tool campaign paying 250 dollars per video plus an 80 dollar intro bonus."
        >
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-[13px] font-medium text-muted">
              <Megaphone size={15} strokeWidth={1.75} aria-hidden /> Example match
            </span>
            <Badge dot="var(--l-field)">Design</Badge>
          </div>
          <p className="mt-4 text-[22px] font-semibold leading-7 tracking-[-0.02em]">Redesign it in one take</p>
          <p className="mt-1 text-[13px] leading-[18px] text-muted">A design tool campaign. The numbers here are an example.</p>

          <div className={`${well} mt-5`}>
            <PathRow name="You" tone="var(--accent)" />
            <PathRow name="Priya Nair" why="your friend, connected since 2025" tone="var(--hop-1)" />
            <PathRow name="Minh Lee" why="product designer, knows Priya" tone="var(--hop-2)" last />
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-md border border-border p-4">
              <div className="text-[12px] font-medium text-muted">Reward</div>
              <div className="num mt-1 text-[22px] leading-7">$250</div>
              <div className="text-[12px] leading-4 text-muted">per approved video</div>
            </div>
            <div className="rounded-md border border-border p-4">
              <div className="text-[12px] font-medium text-muted">Intro bonus</div>
              <div className="num mt-1 text-[22px] leading-7 text-success">+$80</div>
              <div className="text-[12px] leading-4 text-muted">a friend introduced you</div>
            </div>
          </div>
        </div>
      </div>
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
    <Section id="privacy" eyebrow="Privacy" title="What we take, in plain words.">
      <ul className={`${card} grid gap-px overflow-hidden bg-border md:grid-cols-2`}>
        {PRIVACY.map((p) => (
          <li key={p.t} className="flex gap-4 bg-surface p-6">
            <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-surface-2 text-text">
              <Check size={14} strokeWidth={2.25} aria-hidden />
            </span>
            <div>
              <h3 className="text-[15px] font-semibold leading-[22px]">{p.t}</h3>
              <p className="mt-1 text-[14px] leading-[21px] text-muted">{p.d}</p>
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
      <section aria-labelledby="cta-title" className="mx-auto w-full max-w-[1200px] px-4 pb-16 pt-4 md:px-6 md:pb-24">
        <div className="rounded-xl border border-border bg-surface-2 px-6 py-16 text-center md:py-24 dark:bg-panel">
          <h2 id="cta-title" className="display mx-auto max-w-[640px] text-[34px] leading-[1.06] md:text-[52px]">
            See who is one introduction away.
          </h2>
          <p className="mx-auto mt-4 max-w-[460px] text-[17px] leading-[26px] text-muted">Two files, about a minute. Or look around the demo web first.</p>
          <div className="mt-8 flex flex-col items-stretch justify-center gap-2.5 sm:flex-row sm:items-center">
            <ButtonLink href="/upload" size="lg">
              Build your web <ArrowRight size={17} strokeWidth={2} aria-hidden />
            </ButtonLink>
            <ButtonLink href="/explore?demo=1" variant="secondary" size="lg">
              Explore the demo web
            </ButtonLink>
          </div>
        </div>
      </section>
      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-4 px-4 py-8 text-[13px] leading-[18px] text-muted md:flex-row md:items-center md:justify-between md:px-6">
          <Wordmark href="/" size="sm" />
          <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2">
            <Link href="/explore?demo=1" className="hover:text-text">Demo web</Link>
            <Link href="/matches" className="hover:text-text">People to meet</Link>
            <Link href="/campaigns" className="hover:text-text">Campaigns</Link>
            <Link href="/upload" className="hover:text-text">Add your data</Link>
          </nav>
          <span>Built at a hackathon, December 2026.</span>
        </div>
      </footer>
    </>
  );
}
