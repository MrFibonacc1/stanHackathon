import type { ParseSummary } from "@/lib/parsers";
import { AlertIcon, FileIcon } from "@/components/ui/icons";
import { CountUp } from "./CountUp";

export interface PreviewCounts {
  companies: number;
  schools: number;
}

function Counter({ label, value, color }: { label: string; value: number | null; color?: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: color ?? "var(--border-strong)" }} />
        <span className="truncate text-[13px] font-medium text-muted">{label}</span>
      </div>
      <div className="mt-3 text-[30px] font-semibold leading-[34px] tracking-[-0.03em] tabular-nums sm:text-[34px] sm:leading-[38px]">
        {value === null ? <span className="text-faint" aria-label="none">–</span> : <CountUp value={value} />}
      </div>
    </div>
  );
}

const SOURCE: Record<string, { label: string; color: string }> = {
  linkedin: { label: "LinkedIn", color: "var(--l-linkedin)" },
  instagram: { label: "Instagram", color: "var(--l-ig-followers)" },
  unknown: { label: "Not used", color: "var(--faint)" },
};

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** Plain-word lines for the closeness signals. Only counts exist here; message text was never kept. */
function signalLines(s: NonNullable<ParseSummary["signals"]>): string[] {
  const out: string[] = [];
  if (s.messaged) out.push(`${plural(s.messaged, "person", "people")} you have messaged`);
  if (s.twoWayMessages) out.push(`${plural(s.twoWayMessages, "conversation goes", "conversations go")} both ways`);
  if (s.endorsements) out.push(`${plural(s.endorsements, "endorsement", "endorsements")} with ${plural(s.endorsed, "person", "people")}`);
  if (s.recommendations) out.push(plural(s.recommendations, "recommendation", "recommendations"));
  if (s.invitations) out.push(`${plural(s.invitations, "invitation", "invitations")} where we know who reached out`);
  return out;
}

/** The same, for Instagram. Usernames and display names are not shown here, only counts and the uploader's own topics. */
function igSignalLines(s: NonNullable<ParseSummary["igSignals"]>): string[] {
  const out: string[] = [];
  if (s.dmPeople) out.push(`${plural(s.dmPeople, "person", "people")} you DM`);
  if (s.twoWayDms) out.push(`${plural(s.twoWayDms, "chat goes", "chats go")} both ways`);
  if (s.likes) out.push(`${plural(s.likes, "like", "likes")} on accounts you know`);
  if (s.comments) out.push(plural(s.comments, "comment", "comments"));
  if (s.storyLikes) out.push(plural(s.storyLikes, "story like", "story likes"));
  if (s.groupThreads) out.push(`${plural(s.groupThreads, "group chat", "group chats")} skipped`);
  return out;
}

function Closeness({ title, count, lines, topics, children }: {
  title: string; count: React.ReactNode; lines: string[]; topics?: string[]; children: React.ReactNode;
}) {
  return (
    <div className="border-t border-border p-5 first:border-t-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-[14px] font-semibold">{title}</h3>
        <span className="text-[13px] leading-[18px] text-muted">{count}</span>
      </div>
      <ul className="mt-3 flex flex-wrap gap-2">
        {lines.map((line) => (
          <li key={line} className="rounded-pill bg-surface-2 px-3 py-1 text-[13px] leading-[18px]">
            {line}
          </li>
        ))}
        {topics && topics.length > 0 && (
          <li className="rounded-pill bg-surface-2 px-3 py-1 text-[13px] leading-[18px]">
            your topics: {topics.slice(0, 6).join(", ")}
            {topics.length > 6 ? ` and ${topics.length - 6} more` : ""}
          </li>
        )}
      </ul>
      <p className="mt-3 text-[13px] leading-[18px] text-muted">{children}</p>
    </div>
  );
}

export function Preview({ summary, extra }: { summary: ParseSummary; extra: PreviewCounts }) {
  const li = summary.linkedin;
  const ig = summary.instagram;
  const signals = summary.signals ? signalLines(summary.signals) : [];
  const igSignals = summary.igSignals ? igSignalLines(summary.igSignals) : [];
  const igTopics = ig ? summary.igTopics ?? [] : [];
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Counter label="LinkedIn connections" value={li ? li.connections : null} color="var(--l-linkedin)" />
        <Counter label="Instagram followers" value={ig ? ig.followers : null} color="var(--l-ig-followers)" />
        <Counter label="Instagram following" value={ig ? ig.following : null} color="var(--l-ig-following)" />
        <Counter label="Follow both ways" value={ig ? ig.mutual : null} />
        <Counter label="Companies found" value={li ? extra.companies : null} color="var(--l-company)" />
        <Counter label="Schools found" value={li ? extra.schools : null} color="var(--l-school)" />
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-surface shadow-sm">

      {summary.signals && signals.length > 0 && (
        <Closeness
          title={ig && igSignals.length ? "How close you are on LinkedIn" : "How close you are"}
          count={<>
            <span className="num text-text">{summary.signals.connectionsWithSignals.toLocaleString("en-US")}</span>{" "}
            {summary.signals.connectionsWithSignals === 1 ? "connection has" : "connections have"} closeness signals
          </>}
          lines={signals}
        >
          Only these counts are used. Message text was read in this browser to count it and never leaves your device.
        </Closeness>
      )}

      {ig && (igSignals.length > 0 || igTopics.length > 0) && (
        <Closeness
          title={summary.signals && signals.length ? "How close you are on Instagram" : "How close you are"}
          count={summary.igSignals ? <>
            <span className="num text-text">{summary.igSignals.accounts.toLocaleString("en-US")}</span>{" "}
            {summary.igSignals.accounts === 1 ? "account has" : "accounts have"} closeness signals
          </> : null}
          lines={igSignals}
          topics={igTopics}
        >
          Only these counts and your own topics are used. DM text, reactions and links were read in this browser to
          count them and never leave your device. Group chats are not counted.
        </Closeness>
      )}

      <div className="border-t border-border p-5 first:border-t-0">
        <h3 className="text-[14px] font-semibold">Files we read</h3>
        <ul className="mt-3 flex flex-col">
          {summary.files.map((f, i) => {
            const s = SOURCE[f.source] ?? SOURCE.unknown;
            const used = f.source !== "unknown" && f.kind !== "ignored" && f.kind !== "unknown";
            return (
              <li key={`${f.name}-${i}`} className="flex items-center gap-3 border-t border-border py-2 first:border-t-0 first:pt-0">
                <FileIcon className="shrink-0 text-muted" />
                <span className="min-w-0 flex-1 truncate text-[13px]">{f.name}</span>
                <span className="hidden items-center gap-2 text-[13px] text-muted sm:inline-flex">
                  <span aria-hidden className="size-1.5 rounded-full" style={{ background: s.color }} />
                  {s.label}
                  {used ? ` · ${f.kind}` : ""}
                </span>
                <span className="num w-[72px] text-right text-[13px] text-muted">
                  {used ? `${f.rows.toLocaleString("en-US")} ${f.rows === 1 ? "row" : "rows"}` : "skipped"}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      {summary.warnings.length > 0 && (
        <div className="border-t border-border p-5">
          <h3 className="text-[14px] font-semibold">Worth knowing</h3>
          <ul className="mt-3 flex flex-col gap-2">
            {summary.warnings.map((w) => (
              <li key={w} className="flex gap-3 text-[13px] leading-[18px] text-muted">
                <AlertIcon className="mt-px shrink-0 text-warning" />
                <span>{w}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="border-t border-border bg-surface-2/60 px-5 py-4 text-[13px] leading-[18px] text-muted">
        Exports only list the people you know directly. People two and three steps out come from shared schools,
        shared companies and other members&rsquo; webs.
      </p>
      </div>
    </div>
  );
}
