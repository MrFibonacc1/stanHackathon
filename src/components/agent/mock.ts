import type { AgentEvent, AgentPerson, AgentRequest } from "@/lib/api-client";

/**
 * Dev-only scripted agent stream, used when the page URL has `?mock=1` (never in production).
 * Same shape as `api.agentStream`: emits events, resolves after `done`, rejects on abort.
 */

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Aborted", "AbortError"));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
  });
}

const PRIYA = { id: "li:priya-nair-design", name: "Priya Nair", company: "Wealthsimple", position: "Staff Product Designer", isUploader: true };
const VALENTINA = { id: "li:valentina-brown-9ad9eaca", name: "Valentina Brown", company: "Shopify", position: "Senior Product Designer", isUploader: false };

const PEOPLE: AgentPerson[] = [
  {
    person: VALENTINA,
    hop: 2,
    via: PRIYA,
    why: "Designs checkout flows at Shopify and worked with Priya for two years, so Priya can vouch for you both.",
  },
  {
    person: PRIYA,
    hop: 1,
    why: "A direct friend who designs for Wealthsimple, a fintech, and you two talked last week.",
  },
];

const REPLY =
  "Here are the two best ways in.\n\n" +
  "**Valentina Brown** is a Senior Product Designer at Shopify who works on payments, which is close to fintech. " +
  "You can reach her in **2 steps**: Priya Nair knows her well and messaged her this month.\n\n" +
  "**Priya Nair** is already your friend and designs at Wealthsimple. She is the quickest person to ask, and she is also your best introducer.\n\n" +
  "What to do next:\n" +
  "- Ask Priya for a short intro to Valentina, and say what you want to learn.\n" +
  "- Keep it to two lines so Priya can forward it as is.\n" +
  "- If you want fintech advice directly, start with Priya.";

export async function mockAgentStream(body: AgentRequest, onEvent: (e: AgentEvent) => void, signal?: AbortSignal): Promise<void> {
  const last = body.messages[body.messages.length - 1]?.content.toLowerCase() ?? "";
  if (last.includes("fail")) {
    await sleep(500, signal);
    onEvent({ type: "error", message: "The mock agent failed on purpose (your message said “fail”)." });
    return;
  }
  const tools: [string, string, string, string][] = [
    ["t1", "search_people", "Searching people in your web", "14 product designers, 5 in fintech"],
    ["t2", "find_path", "Finding the path to Valentina Brown", "2 steps, through Priya Nair"],
    ["t3", "best_introducer", "Picking the best introducer", "Priya Nair, messaged 6 days ago"],
  ];
  await sleep(350, signal);
  for (const [id, name, label, summary] of tools) {
    onEvent({ type: "tool", id, name, label, status: "running" });
    await sleep(650, signal);
    onEvent({ type: "tool", id, name, label, status: "done", summary });
    await sleep(120, signal);
  }
  const words = REPLY.split(/(?<=\s)/);
  for (let i = 0; i < words.length; i += 3) {
    onEvent({ type: "delta", text: words.slice(i, i + 3).join("") });
    await sleep(28, signal);
  }
  await sleep(150, signal);
  onEvent({
    type: "done",
    reply: REPLY,
    people: PEOPLE,
    suggestions: ["Draft the intro to Valentina", "Who else designs at Shopify?", "Who should I reconnect with?"],
    source: last.includes("basic") ? "basic" : "ai",
  });
}
