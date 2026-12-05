import { Fragment, type ReactNode } from "react";

/**
 * A tiny, safe markdown renderer for agent replies: paragraphs, bullet and numbered lists,
 * **bold**, `code` and "# headings" (shown as bold lines). Builds React nodes only, never HTML,
 * so model output can't inject markup.
 */

type Block = { kind: "p"; lines: string[] } | { kind: "ul" | "ol"; items: string[] } | { kind: "h"; text: string };

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;
const HEADING = /^\s*#{1,4}\s+(.*)$/;

function parse(text: string): Block[] {
  const blocks: Block[] = [];
  let cur: Block | null = null;
  const push = () => {
    if (cur) blocks.push(cur);
    cur = null;
  };
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      push();
      continue;
    }
    const h = HEADING.exec(line);
    if (h) {
      push();
      blocks.push({ kind: "h", text: h[1] });
      continue;
    }
    const b = BULLET.exec(line);
    const n = b ? null : NUMBERED.exec(line);
    const kind = b ? "ul" : n ? "ol" : null;
    if (kind) {
      const item = (b ?? n)![1];
      if (cur && cur.kind === kind) cur.items.push(item);
      else {
        push();
        cur = { kind, items: [item] };
      }
      continue;
    }
    // A wrapped line right after a list item continues that item.
    if (cur && (cur.kind === "ul" || cur.kind === "ol") && /^\s{2,}/.test(raw)) {
      cur.items[cur.items.length - 1] += " " + line.trim();
      continue;
    }
    if (cur && cur.kind === "p") cur.lines.push(line.trim());
    else {
      push();
      cur = { kind: "p", lines: [line.trim()] };
    }
  }
  push();
  return blocks;
}

function inline(text: string): ReactNode {
  // An unclosed ** while streaming is shown as plain text until it closes.
  const parts = text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g);
  return parts.map((part, i) => {
    if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-text">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={i} className="rounded-[6px] bg-surface-2 px-1 py-px font-mono text-[0.9em]">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={i}>{part}</Fragment>;
  });
}

export function Markdown({ text, className }: { text: string; className?: string }) {
  const blocks = parse(text);
  return (
    <div className={className}>
      {blocks.map((b, i) => {
        if (b.kind === "h") {
          return (
            <p key={i} className="mt-4 font-semibold text-text first:mt-0">
              {inline(b.text)}
            </p>
          );
        }
        if (b.kind === "p") {
          return (
            <p key={i} className="mt-3 first:mt-0">
              {b.lines.map((l, j) => (
                <Fragment key={j}>
                  {j > 0 && <br />}
                  {inline(l)}
                </Fragment>
              ))}
            </p>
          );
        }
        const List = b.kind === "ul" ? "ul" : "ol";
        return (
          <List
            key={i}
            className={
              "mt-3 space-y-1.5 pl-5 first:mt-0 " +
              (b.kind === "ul" ? "list-disc marker:text-faint" : "list-decimal marker:text-muted marker:font-mono marker:text-[0.9em]")
            }
          >
            {b.items.map((item, j) => (
              <li key={j} className="pl-1">
                {inline(item)}
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
